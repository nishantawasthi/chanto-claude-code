import { expect, test } from 'claude-code/testing'

import {
  deleteGoneEntries,
  deleteSessionEntry,
  readSessionEntries,
  writeSessionEntry,
  type ProgressFilesHost,
} from './progress-files'
import type { SessionEntry } from './progress-model'

const NOW_MS = 1_800_000_000_000
const MINUTE_MS = 60_000
const HOME = '/home/tester'
const FOLDER = `${HOME}/.claude/session-progress`

function sessionEntry(overrides: Partial<SessionEntry> = {}): SessionEntry {
  return {
    sessionId: 'session-1',
    sessionName: 'homepage',
    isBusy: false,
    steps: [],
    agents: [],
    heartbeatAtMs: NOW_MS,
    ...overrides,
  }
}

function nameOf(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1)
}

// A test's own $ may not call $.env.get (the host allows only what the plugin's scanned module calls), so the files live in memory.
function hostWithFiles(files: Map<string, string>, modifiedAtMs = NOW_MS): ProgressFilesHost {
  const host = {
    env: { get: async (name: string) => (name === 'HOME' ? HOME : undefined) },
    fs: {
      write: async (path: string, text: string) => void files.set(path, text),
      read: async (path: string) => files.get(path) ?? Promise.reject(new Error(`read ${path} failed: ENOENT`)),
      list: async () =>
        [...files.keys()].map(path => ({ name: nameOf(path), kind: 'file', size: 0, mtimeMs: modifiedAtMs, isLink: false })),
    },
    process: {
      run: async ([command, flag, path]: readonly string[]) => {
        const isForcedRemove = command === 'rm' && flag === '-f' && path !== undefined
        if (isForcedRemove) files.delete(path)
        return { exitCode: 0, stdout: '', stderr: '' }
      },
    },
  }

  return host as unknown as ProgressFilesHost
}

test('an entry is written as JSON to its session file', async () => {
  const files = new Map<string, string>()
  const host = hostWithFiles(files)
  const entry = sessionEntry({ task: 'Keyboard-first Mac', steps: [{ title: 'Plan', state: 'active' }] })

  await writeSessionEntry(host, entry)

  expect(JSON.parse(files.get(`${FOLDER}/session-1.json`) ?? '')).toEqual(entry)
})

test('deleting an entry removes its session file', async () => {
  const files = new Map<string, string>()
  const host = hostWithFiles(files)

  await writeSessionEntry(host, sessionEntry())
  await deleteSessionEntry(host, 'session-1')

  expect(files.has(`${FOLDER}/session-1.json`)).toBe(false)
})

test('deleting a missing file does not throw', async () => {
  const files = new Map<string, string>()

  await deleteSessionEntry(hostWithFiles(files), 'never-written')

  expect(files.size).toBe(0)
})

test('an entry without a heartbeat for 11 minutes is deleted and a fresh one is kept', async () => {
  const files = new Map<string, string>()
  const host = hostWithFiles(files)

  await writeSessionEntry(host, sessionEntry({ sessionId: 'session-gone', heartbeatAtMs: NOW_MS - 11 * MINUTE_MS }))
  await writeSessionEntry(host, sessionEntry({ sessionId: 'session-fresh', heartbeatAtMs: NOW_MS - 1 * MINUTE_MS }))
  await deleteGoneEntries(host, 'session-1', NOW_MS)

  expect([...files.keys()]).toEqual([`${FOLDER}/session-fresh.json`])
})

test("this session's own file is kept even with an old heartbeat", async () => {
  const files = new Map<string, string>()
  const host = hostWithFiles(files)

  await writeSessionEntry(host, sessionEntry({ heartbeatAtMs: NOW_MS - 11 * MINUTE_MS }))
  await deleteGoneEntries(host, 'session-1', NOW_MS)

  expect(files.has(`${FOLDER}/session-1.json`)).toBe(true)
})

test('an unparsable file is kept while young and deleted once its modification time is old', async () => {
  const files = new Map([[`${FOLDER}/half-written.json`, '{"sessionId":']])

  await deleteGoneEntries(hostWithFiles(files, NOW_MS - 1 * MINUTE_MS), 'session-1', NOW_MS)
  expect(files.size).toBe(1)

  await deleteGoneEntries(hostWithFiles(files, NOW_MS - 11 * MINUTE_MS), 'session-1', NOW_MS)
  expect(files.size).toBe(0)
})

test('a gone file is deleted by its listed name, whatever session id it holds', async () => {
  const files = new Map([[`${FOLDER}/renamed.json`, JSON.stringify(sessionEntry({ sessionId: '../elsewhere', heartbeatAtMs: 0 }))]])

  await deleteGoneEntries(hostWithFiles(files), 'session-1', NOW_MS)

  expect(files.size).toBe(0)
})

test('reading the entries skips a file whose step or agent is not an object of the right shape', async () => {
  const badSteps = [null, { title: 'Plan' }, { title: 'Plan', state: 'later' }, { title: 5, state: 'done' }]
  const files = new Map([
    ...badSteps.map((step, index) => [`${FOLDER}/step-${index}.json`, JSON.stringify({ ...sessionEntry(), steps: [step] })] as const),
    [`${FOLDER}/agent.json`, JSON.stringify({ ...sessionEntry(), agents: [null] })],
    [`${FOLDER}/agent-partial.json`, JSON.stringify({ ...sessionEntry(), agents: [{ id: 'a1' }] })],
  ])

  expect(await readSessionEntries(hostWithFiles(files))).toEqual([])
})

test('reading the entries skips a half written file and a file that is not JSON', async () => {
  const files = new Map([
    [`${FOLDER}/half-written.json`, '{"sessionId":'],
    [`${FOLDER}/notes.txt`, JSON.stringify(sessionEntry({ sessionId: 'notes' }))],
  ])
  const host = hostWithFiles(files)
  await writeSessionEntry(host, sessionEntry({ sessionId: 'session-2', task: 'Batch 12' }))

  expect(await readSessionEntries(host)).toEqual([sessionEntry({ sessionId: 'session-2', task: 'Batch 12' })])
})
