import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, beforeEach, describe, mock, test } from 'node:test'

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

const mockupRequest = { ask: 'pick a mockup', sinceMs: NOW_MS }

const runningCoder = { id: 'agent-1', agentType: 'coder', description: 'Build it', startedAtMs: NOW_MS }
const finishedCoder = { ...runningCoder, finishedAtMs: NOW_MS, outcome: 'failed' } as const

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
  const loggedErrors = mock.method(console, 'error', () => {})
  let folder = ''

  beforeEach(() => loggedErrors.mock.resetCalls())
  after(() => loggedErrors.mock.restore())

  before(async () => {
    folder = await mkdtemp(join(tmpdir(), 'session-board-'))
    await writeFile(join(folder, 'fresh.json'), JSON.stringify(sessionEntry({ sessionId: 'fresh', isBusy: true, waitingOn: permissionWait, needsYou: mockupRequest })))
    await writeFile(join(folder, 'quiet.json'), JSON.stringify(sessionEntry({ sessionId: 'quiet', heartbeatAtMs: NOW_MS - STALE_AFTER_MS - 1, waitingOn: permissionWait, needsYou: mockupRequest })))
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

  test('a session gone quiet loses its open prompt and its request, a fresh one keeps both', async () => {
    const sessions = await readBoardSessions(folder, NOW_MS)
    assert.deepEqual(sessions.map(({ waitingOn }) => waitingOn), [permissionWait, undefined])
    assert.deepEqual(sessions.map(({ needsYou }) => needsYou), [mockupRequest, undefined])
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

  test('an entry with no session name or busy flag, or with a task or finish time of another type, is skipped', async () => {
    const wrongFields = { 'no-name': { sessionName: undefined }, 'no-busy-flag': { isBusy: undefined }, 'number-task': { task: 7 }, 'text-finish': { finishedAtMs: 'noon' }, 'unknown-outcome': { finishedAgents: [{ ...finishedCoder, outcome: 'paused' }] }, 'no-finish-time': { finishedAgents: [runningCoder] }, 'agents-not-listed': { finishedAgents: {} }, 'text-turn-end': { lastTurn: { endedAtMs: 'noon', isAnswered: true } }, 'no-answer-flag': { lastTurn: { endedAtMs: NOW_MS } }, 'request-with-no-time': { needsYou: { ask: 'pick a mockup' } }, 'text-start': { startedAtMs: 'noon' }, 'text-step-start': { currentStepSinceMs: 'noon' } }
    const wrongFolder = await mkdtemp(join(tmpdir(), 'session-board-wrong-'))
    for (const [sessionId, fields] of Object.entries(wrongFields)) {
      await writeFile(join(wrongFolder, `${sessionId}.json`), JSON.stringify({ ...sessionEntry({ sessionId }), ...fields }))
    }

    const sessions = await readBoardSessions(wrongFolder, NOW_MS)
    await rm(wrongFolder, { recursive: true, force: true })

    assert.deepEqual(sessions, [])
  })

  test('finished agents and the last turn reach the board as written', async () => {
    const restingFolder = await mkdtemp(join(tmpdir(), 'session-board-resting-'))
    const restingFacts = { finishedAgents: [finishedCoder], lastTurn: { endedAtMs: NOW_MS, isAnswered: false } }
    await writeFile(join(restingFolder, 'resting.json'), JSON.stringify(sessionEntry({ sessionId: 'resting', ...restingFacts })))

    const [{ group, finishedAgents, lastTurn }] = await readBoardSessions(restingFolder, NOW_MS)
    await rm(restingFolder, { recursive: true, force: true })

    assert.equal(group, 'idle')
    assert.deepEqual({ finishedAgents, lastTurn }, restingFacts)
  })

  test('a file that is not an entry or cannot be read is logged once, and a half written one is not', async () => {
    const skippedFolder = await mkdtemp(join(tmpdir(), 'session-board-skipped-'))
    await writeFile(join(skippedFolder, 'half-written.json'), '{"sessionId": "half')
    await writeFile(join(skippedFolder, 'other-shape.json'), '{}')
    await mkdir(join(skippedFolder, 'unreadable.json'))

    await readBoardSessions(skippedFolder, NOW_MS)
    await readBoardSessions(skippedFolder, NOW_MS)
    await rm(skippedFolder, { recursive: true, force: true })

    const loggedLines = loggedErrors.mock.calls.map(({ arguments: [line] }) => String(line)).sort()
    assert.equal(loggedLines.length, 2)
    assert.match(loggedLines[0], /other-shape\.json/)
    assert.match(loggedLines[1], /unreadable\.json/)
  })

  test('a session stays on the board while its file is half written, until its heartbeat is too old', async () => {
    const rewrittenFolder = await mkdtemp(join(tmpdir(), 'session-board-rewritten-'))
    const sessionPath = join(rewrittenFolder, 'session-a.json')
    const readSessionIds = async (nowMs: number) => (await readBoardSessions(rewrittenFolder, nowMs)).map(({ sessionId }) => sessionId)

    await writeFile(sessionPath, JSON.stringify(sessionEntry()))
    assert.deepEqual(await readSessionIds(NOW_MS), ['session-a'])

    await writeFile(sessionPath, '{"sessionId": "sess')
    assert.deepEqual(await readSessionIds(NOW_MS), ['session-a'])
    assert.deepEqual(await readSessionIds(NOW_MS + HIDDEN_AFTER_MS + 1), [])

    await rm(rewrittenFolder, { recursive: true, force: true })
    assert.deepEqual(await readSessionIds(NOW_MS), [])
  })

  test('a missing folder reads as no sessions', async () => {
    assert.deepEqual(await readBoardSessions(join(folder, 'missing'), NOW_MS), [])
  })
})
