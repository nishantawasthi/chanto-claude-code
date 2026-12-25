import { expect, test } from 'claude-code/testing'

import {
  deleteGoneEntries,
  deleteSessionEntry,
  progressFolder,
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
    sessionName: 'orders',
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
      remove: async (path: string) => {
        if (!files.delete(path)) throw new Error(`remove ${path} failed: ENOENT`)
      },
      rename: async (from: string, to: string) => {
        const text = files.get(from)
        if (text === undefined) throw new Error(`rename ${from} failed: ENOENT`)

        files.set(to, text)
        files.delete(from)
      },
    },
  }

  return host as unknown as ProgressFilesHost
}

function hostWithHeldRename(files: Map<string, string>) {
  const host = hostWithFiles(files)
  let releaseRename = () => {}
  let markRenameReached = () => {}
  const renameReleased = new Promise<void>(resolve => (releaseRename = resolve))
  const renameReached = new Promise<void>(resolve => (markRenameReached = resolve))

  const heldRename = async (from: string, to: string) => {
    markRenameReached()
    await renameReleased
    await host.fs.rename(from, to)
  }

  return { host: { ...host, fs: { ...host.fs, rename: heldRename } }, renameReached, releaseRename }
}

test('the progress folder is inside CLAUDE_CONFIG_DIR when that is set', () => {
  const folder = progressFolder({ CLAUDE_CONFIG_DIR: '/config/claude', HOME, USERPROFILE: 'C:\\Users\\tester' })

  expect(folder).toBe('/config/claude/session-progress')
})

test('the progress folder is inside .claude in HOME when CLAUDE_CONFIG_DIR and USERPROFILE are unset or empty', () => {
  expect(progressFolder({ HOME })).toBe(FOLDER)
  expect(progressFolder({ CLAUDE_CONFIG_DIR: '', HOME, USERPROFILE: '' })).toBe(FOLDER)
})

test('the progress folder is inside .claude in USERPROFILE on Windows, even when Git Bash sets HOME to another drive', () => {
  const expectedFolder = 'C:\\Users\\tester\\.claude\\session-progress'

  expect(progressFolder({ USERPROFILE: 'C:\\Users\\tester', HOME: 'H:\\' })).toBe(expectedFolder)
  expect(progressFolder({ CLAUDE_CONFIG_DIR: '', HOME: '', USERPROFILE: 'C:\\Users\\tester\\' })).toBe(expectedFolder)
})

test('the progress folder names all three variables when none is set', () => {
  const findFolder = () => progressFolder({ CLAUDE_CONFIG_DIR: '', HOME: '' })

  expect(findFolder).toThrow('Set CLAUDE_CONFIG_DIR, USERPROFILE or HOME to find the progress folder.')
})

test('an entry is written as JSON to its session file', async () => {
  const files = new Map<string, string>()
  const host = hostWithFiles(files)
  const entry = sessionEntry({ task: 'Ship the invoice export', steps: [{ title: 'Plan', state: 'active' }] })

  await writeSessionEntry(host, entry)

  expect(JSON.parse(files.get(`${FOLDER}/session-1.json`) ?? '')).toEqual(entry)
})

test('while an entry is being written, readers get the last whole entry and never the file being written', async () => {
  const files = new Map<string, string>()
  const { host, renameReached, releaseRename } = hostWithHeldRename(files)
  await writeSessionEntry(hostWithFiles(files), sessionEntry({ task: 'Batch 11' }))

  const writing = writeSessionEntry(host, sessionEntry({ task: 'Batch 12' }))
  await renameReached
  expect(await readSessionEntries(host)).toEqual([sessionEntry({ task: 'Batch 11' })])

  releaseRename()
  await writing
  expect(await readSessionEntries(host)).toEqual([sessionEntry({ task: 'Batch 12' })])
  expect([...files.keys()]).toEqual([`${FOLDER}/session-1.json`])
})

test('deleting an entry removes its session file', async () => {
  const files = new Map<string, string>()
  const host = hostWithFiles(files)

  await writeSessionEntry(host, sessionEntry())
  await deleteSessionEntry(host, 'session-1')

  expect(files.has(`${FOLDER}/session-1.json`)).toBe(false)
})

test('deleting an entry removes only its own session file', async () => {
  const files = new Map<string, string>()
  const host = hostWithFiles(files)

  await writeSessionEntry(host, sessionEntry())
  await writeSessionEntry(host, sessionEntry({ sessionId: 'session-2' }))
  await deleteSessionEntry(host, 'session-1')

  expect([...files.keys()]).toEqual([`${FOLDER}/session-2.json`])
})

test('deleting a file that fails for another reason than a missing file throws', async () => {
  const host = hostWithFiles(new Map())
  const lockedHost = { ...host, fs: { ...host.fs, remove: async () => Promise.reject(new Error('remove failed: EBUSY')) } }

  await expect(deleteSessionEntry(lockedHost, 'session-1')).rejects.toThrow(/EBUSY/)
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

test('a file left half written by a stopped session is kept while young and deleted once its modification time is old', async () => {
  const files = new Map([[`${FOLDER}/session-9.json.writing`, '{"sessionId":']])

  await deleteGoneEntries(hostWithFiles(files, NOW_MS - 1 * MINUTE_MS), 'session-1', NOW_MS)
  expect(files.size).toBe(1)

  await deleteGoneEntries(hostWithFiles(files, NOW_MS - 11 * MINUTE_MS), 'session-1', NOW_MS)
  expect(files.size).toBe(0)
})

test('two saves of one session at the same time both succeed and leave one file', async () => {
  const files = new Map<string, string>()
  const host = hostWithFiles(files)

  await Promise.all([writeSessionEntry(host, sessionEntry()), writeSessionEntry(host, sessionEntry())])

  expect([...files.keys()]).toEqual([`${FOLDER}/session-1.json`])
})

test('a gone file is deleted by its listed name, whatever session id it holds', async () => {
  const files = new Map([[`${FOLDER}/renamed.json`, JSON.stringify(sessionEntry({ sessionId: '../elsewhere', heartbeatAtMs: 0 }))]])

  await deleteGoneEntries(hostWithFiles(files), 'session-1', NOW_MS)

  expect(files.size).toBe(0)
})

test('reading the entries before the first save finds none, and a file gone since the listing is skipped', async () => {
  const host = hostWithFiles(new Map())
  const missingFolder = async () => Promise.reject(new Error(`list ${FOLDER} failed: ENOENT`))
  const listedThenGone = async () => [{ name: 'session-2.json', kind: 'file' as const, size: 0, mtimeMs: NOW_MS, isLink: false }]

  expect(await readSessionEntries({ ...host, fs: { ...host.fs, list: missingFolder } })).toEqual([])
  expect(await readSessionEntries({ ...host, fs: { ...host.fs, list: listedThenGone } })).toEqual([])
})

test('reading the entries throws when the folder or a file in it cannot be read', async () => {
  const host = hostWithFiles(new Map([[`${FOLDER}/session-2.json`, JSON.stringify(sessionEntry())]]))
  const refuse = async () => Promise.reject(new Error('failed: EACCES'))

  await expect(readSessionEntries({ ...host, fs: { ...host.fs, list: refuse } })).rejects.toThrow(/EACCES/)
  await expect(readSessionEntries({ ...host, fs: { ...host.fs, read: refuse } })).rejects.toThrow(/EACCES/)
})

test('reading the entries skips a file whose step, agent, request or start time does not have the right shape', async () => {
  const badSteps = [null, { title: 'Plan' }, { title: 'Plan', state: 'later' }, { title: 5, state: 'done' }]
  const files = new Map([
    ...badSteps.map((step, index) => [`${FOLDER}/step-${index}.json`, JSON.stringify({ ...sessionEntry(), steps: [step] })] as const),
    [`${FOLDER}/agent.json`, JSON.stringify({ ...sessionEntry(), agents: [null] })],
    [`${FOLDER}/request.json`, JSON.stringify({ ...sessionEntry(), needsYou: { ask: 'pick a mockup' } })],
    [`${FOLDER}/start.json`, JSON.stringify({ ...sessionEntry(), startedAtMs: 'today' })],
    [`${FOLDER}/agent-partial.json`, JSON.stringify({ ...sessionEntry(), agents: [{ id: 'a1' }] })],
  ])

  expect(await readSessionEntries(hostWithFiles(files))).toEqual([])
})

test('reading the entries skips a half written file, a file left being written and a file that is not JSON', async () => {
  const files = new Map([
    [`${FOLDER}/half-written.json`, '{"sessionId":'],
    [`${FOLDER}/session-9.json.writing`, JSON.stringify(sessionEntry({ sessionId: 'session-9' }))],
    [`${FOLDER}/notes.txt`, JSON.stringify(sessionEntry({ sessionId: 'notes' }))],
  ])
  const host = hostWithFiles(files)
  await writeSessionEntry(host, sessionEntry({ sessionId: 'session-2', task: 'Batch 12' }))

  expect(await readSessionEntries(host)).toEqual([sessionEntry({ sessionId: 'session-2', task: 'Batch 12' })])
})
