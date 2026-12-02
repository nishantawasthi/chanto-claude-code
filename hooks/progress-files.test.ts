import { expect, test } from 'claude-code/testing'

import { deleteSessionEntry, readLiveEntries, writeSessionEntry, type ProgressFilesHost } from './progress-files'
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

function folderOf(path: string): string {
  return path.slice(0, path.lastIndexOf('/'))
}

function nameOf(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1)
}

// A test's own $ may not call $.env.get (the host allows only what the plugin's scanned module calls), so the files live in memory.
function hostWithFiles(files: Map<string, string>): ProgressFilesHost {
  const pathsIn = (folder: string) => [...files.keys()].filter(path => folderOf(path) === folder)

  const host = {
    env: { get: async (name: string) => (name === 'HOME' ? HOME : undefined) },
    fs: {
      write: async (path: string, text: string) => void files.set(path, text),
      read: async (path: string) => {
        const text = files.get(path)
        if (text === undefined) throw new Error(`read ${path} failed: ENOENT`)
        return text
      },
      exists: async (path: string) => pathsIn(path).length > 0,
      list: async (folder: string) =>
        pathsIn(folder).map(path => ({ name: nameOf(path), kind: 'file', size: 0, mtimeMs: 0, isLink: false })),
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

test('a written entry is read back', async () => {
  const host = hostWithFiles(new Map())
  const entry = sessionEntry({ task: 'Keyboard-first Mac', steps: [{ title: 'Plan', state: 'active' }] })

  await writeSessionEntry(host, entry)

  expect(await readLiveEntries(host, NOW_MS)).toEqual([entry])
})

test('a half written file is skipped and the valid one beside it is returned', async () => {
  const files = new Map<string, string>()
  const host = hostWithFiles(files)
  const entry = sessionEntry()

  await writeSessionEntry(host, entry)
  files.set(`${FOLDER}/session-2.json`, '{"sessionId":')
  files.set(`${FOLDER}/session-3.json`, '{"sessionName":"no id"}')

  expect(await readLiveEntries(host, NOW_MS)).toEqual([entry])
})

test('a file missing its steps, agents or a numeric heartbeat is skipped', async () => {
  const files = new Map<string, string>()
  const host = hostWithFiles(files)
  const { steps, ...withoutSteps } = sessionEntry({ sessionId: 'no-steps' })
  const { agents, ...withoutAgents } = sessionEntry({ sessionId: 'no-agents' })

  files.set(`${FOLDER}/no-steps.json`, JSON.stringify(withoutSteps))
  files.set(`${FOLDER}/no-agents.json`, JSON.stringify(withoutAgents))
  files.set(`${FOLDER}/text-heartbeat.json`, JSON.stringify({ ...sessionEntry(), heartbeatAtMs: 'soon' }))

  expect(await readLiveEntries(host, NOW_MS)).toEqual([])
})

test('a file with a malformed step or agent is skipped', async () => {
  const files = new Map<string, string>()
  const host = hostWithFiles(files)

  files.set(`${FOLDER}/number-step.json`, JSON.stringify({ ...sessionEntry({ sessionId: 'number-step' }), steps: [1] }))
  files.set(`${FOLDER}/null-agent.json`, JSON.stringify({ ...sessionEntry({ sessionId: 'null-agent' }), agents: [null] }))

  expect(await readLiveEntries(host, NOW_MS)).toEqual([])
})

test('a gone entry is deleted by its file name, whatever session id it holds', async () => {
  const files = new Map<string, string>()
  const host = hostWithFiles(files)
  const goneEntry = sessionEntry({ sessionId: 'session-inside', heartbeatAtMs: NOW_MS - 11 * MINUTE_MS })

  files.set(`${FOLDER}/renamed.json`, JSON.stringify(goneEntry))

  expect(await readLiveEntries(host, NOW_MS)).toEqual([])
  expect(files.has(`${FOLDER}/renamed.json`)).toBe(false)
})

test('an entry without a heartbeat for 11 minutes is deleted and not returned', async () => {
  const files = new Map<string, string>()
  const host = hostWithFiles(files)
  const liveEntry = sessionEntry()
  const goneEntry = sessionEntry({ sessionId: 'session-gone', heartbeatAtMs: NOW_MS - 11 * MINUTE_MS })

  await writeSessionEntry(host, liveEntry)
  await writeSessionEntry(host, goneEntry)

  expect(await readLiveEntries(host, NOW_MS)).toEqual([liveEntry])
  expect(files.has(`${FOLDER}/session-gone.json`)).toBe(false)
})

test('deleting a missing file does not throw', async () => {
  const host = hostWithFiles(new Map())

  await deleteSessionEntry(host, 'never-written')

  expect(await readLiveEntries(host, NOW_MS)).toEqual([])
})
