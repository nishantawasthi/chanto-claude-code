import { expect, test } from 'claude-code/testing'

import { deleteSessionEntry, writeSessionEntry, type ProgressFilesHost } from './progress-files'
import type { SessionEntry } from './progress-model'

const NOW_MS = 1_800_000_000_000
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

// A test's own $ may not call $.env.get (the host allows only what the plugin's scanned module calls), so the files live in memory.
function hostWithFiles(files: Map<string, string>): ProgressFilesHost {
  const host = {
    env: { get: async (name: string) => (name === 'HOME' ? HOME : undefined) },
    fs: { write: async (path: string, text: string) => void files.set(path, text) },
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
