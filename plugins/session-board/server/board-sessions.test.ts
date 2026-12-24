import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, describe, test } from 'node:test'

import type { SessionEntry } from '../shared/board-session.ts'
import { groupOf, HIDDEN_AFTER_MS, readBoardSessions, STALE_AFTER_MS } from './board-sessions.ts'

const NOW_MS = 1_800_000_000_000

function sessionEntry(overrides: Partial<SessionEntry> = {}): SessionEntry {
  return {
    sessionId: 'session-a',
    sessionName: 'Session A',
    isBusy: false,
    task: 'Build the server',
    steps: [{ title: 'Scaffold', state: 'active' }],
    agents: [],
    heartbeatAtMs: NOW_MS,
    ...overrides,
  }
}

const permissionWait = { kind: 'permission', sinceMs: NOW_MS } as const

const runningCoder = { id: 'agent-1', agentType: 'coder', description: 'Build it', startedAtMs: NOW_MS }

describe('groupOf', () => {
  test('every step done is done', () => {
    const entry = sessionEntry({ steps: [{ title: 'Scaffold', state: 'done' }, { title: 'Tests', state: 'done' }] })
    assert.equal(groupOf(entry, NOW_MS), 'done')
  })

  test('done beats stale', () => {
    const entry = sessionEntry({ steps: [{ title: 'Scaffold', state: 'done' }], heartbeatAtMs: NOW_MS - STALE_AFTER_MS - 1 })
    assert.equal(groupOf(entry, NOW_MS), 'done')
  })

  test('no heartbeat for 2 minutes is stale, even while busy', () => {
    const entry = sessionEntry({ isBusy: true, agents: [runningCoder], heartbeatAtMs: NOW_MS - STALE_AFTER_MS - 1 })
    assert.equal(groupOf(entry, NOW_MS), 'stale')
  })

  test('a heartbeat exactly 2 minutes old is not stale yet', () => {
    assert.equal(groupOf(sessionEntry({ heartbeatAtMs: NOW_MS - STALE_AFTER_MS }), NOW_MS), 'idle')
  })

  test('busy is working', () => {
    assert.equal(groupOf(sessionEntry({ isBusy: true }), NOW_MS), 'working')
  })

  test('a running agent is working', () => {
    assert.equal(groupOf(sessionEntry({ agents: [runningCoder] }), NOW_MS), 'working')
  })

  test('not busy and no agent is idle', () => {
    assert.equal(groupOf(sessionEntry(), NOW_MS), 'idle')
  })

  test('no task and no steps is idle, not done', () => {
    assert.equal(groupOf(sessionEntry({ task: undefined, steps: [] }), NOW_MS), 'idle')
  })
})

describe('readBoardSessions', () => {
  let folder = ''

  before(async () => {
    folder = await mkdtemp(join(tmpdir(), 'session-board-'))
    await writeFile(join(folder, 'fresh.json'), JSON.stringify(sessionEntry({ sessionId: 'fresh', isBusy: true, waitingOn: permissionWait })))
    await writeFile(join(folder, 'quiet.json'), JSON.stringify(sessionEntry({ sessionId: 'quiet', heartbeatAtMs: NOW_MS - STALE_AFTER_MS - 1, waitingOn: permissionWait })))
    await writeFile(join(folder, 'gone.json'), JSON.stringify(sessionEntry({ sessionId: 'gone', heartbeatAtMs: NOW_MS - HIDDEN_AFTER_MS - 1 })))
    await writeFile(join(folder, 'half-written.json'), JSON.stringify(sessionEntry({ sessionId: 'half-written' })).slice(0, 40))
    await writeFile(join(folder, 'not-an-entry.json'), JSON.stringify({ sessionId: 'not-an-entry' }))
    await writeFile(join(folder, 'null-step.json'), JSON.stringify({ ...sessionEntry({ sessionId: 'null-step' }), steps: [null] }))
    await writeFile(join(folder, 'unknown-state.json'), JSON.stringify({ ...sessionEntry({ sessionId: 'unknown-state' }), steps: [{ title: 'Scaffold', state: 'paused' }] }))
    await writeFile(join(folder, 'untitled-step.json'), JSON.stringify({ ...sessionEntry({ sessionId: 'untitled-step' }), steps: [{ state: 'done' }] }))
    await writeFile(join(folder, 'null-agent.json'), JSON.stringify({ ...sessionEntry({ sessionId: 'null-agent' }), agents: [null] }))
    await writeFile(join(folder, 'unknown-wait.json'), JSON.stringify({ ...sessionEntry({ sessionId: 'unknown-wait' }), waitingOn: { kind: 'coffee', sinceMs: NOW_MS } }))
    await writeFile(join(folder, 'notes.txt'), JSON.stringify(sessionEntry({ sessionId: 'notes' })))
  })

  after(() => rm(folder, { recursive: true, force: true }))

  test('returns the shown sessions with their group, sorted by file name', async () => {
    const sessions = await readBoardSessions(folder, NOW_MS)
    assert.deepEqual(sessions.map(({ sessionId, group }) => ({ sessionId, group })), [
      { sessionId: 'fresh', group: 'working' },
      { sessionId: 'quiet', group: 'stale' },
    ])
  })

  test('a session gone quiet loses its open prompt, a fresh one keeps it', async () => {
    const sessions = await readBoardSessions(folder, NOW_MS)
    assert.deepEqual(sessions.map(({ waitingOn }) => waitingOn), [permissionWait, undefined])
  })

  test('a file with no heartbeat for 10 minutes is hidden', async () => {
    const sessionIds = (await readBoardSessions(folder, NOW_MS)).map(session => session.sessionId)
    assert.ok(!sessionIds.includes('gone'))
  })

  test('a broken file, a file without the entry fields and a file that is not .json are skipped', async () => {
    const sessionIds = (await readBoardSessions(folder, NOW_MS)).map(session => session.sessionId)
    assert.ok(!sessionIds.includes('half-written'))
    assert.ok(!sessionIds.includes('not-an-entry'))
    assert.ok(!sessionIds.includes('notes'))
  })

  test('a step, an agent or a wait that is not shaped like one skips the whole file', async () => {
    const sessionIds = (await readBoardSessions(folder, NOW_MS)).map(session => session.sessionId)
    for (const skippedId of ['null-step', 'unknown-state', 'untitled-step', 'null-agent', 'unknown-wait']) assert.ok(!sessionIds.includes(skippedId), skippedId)
  })

  test('a missing folder reads as no sessions', async () => {
    assert.deepEqual(await readBoardSessions(join(folder, 'missing'), NOW_MS), [])
  })
})
