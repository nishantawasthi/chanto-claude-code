import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'

import type { BoardSession, SessionEntry, SessionGroup } from '../shared/board-session.ts'

export const STALE_AFTER_MS = 120_000
export const HIDDEN_AFTER_MS = 600_000

const PROGRESS_FILE_SUFFIX = '.json'

export function groupOf(entry: SessionEntry, nowMs: number): SessionGroup {
  const isDone = entry.steps.length > 0 && entry.steps.every(step => step.state === 'done')
  const isStale = nowMs - entry.heartbeatAtMs > STALE_AFTER_MS
  const isWorking = entry.isBusy || entry.agents.length > 0

  if (isDone) return 'done'
  if (isStale) return 'stale'
  if (isWorking) return 'working'
  return 'idle'
}

function isSessionEntry(parsed: unknown): parsed is SessionEntry {
  if (typeof parsed !== 'object' || parsed === null) return false

  const { sessionId, heartbeatAtMs, steps, agents } = parsed as Record<string, unknown>
  return typeof sessionId === 'string' && typeof heartbeatAtMs === 'number' && Array.isArray(steps) && Array.isArray(agents)
}

// The mod writes without a rename, so a half written file is normal: it is skipped and read again next time.
async function readSessionEntry(filePath: string): Promise<SessionEntry | undefined> {
  try {
    const parsed: unknown = JSON.parse(await readFile(filePath, 'utf8'))
    return isSessionEntry(parsed) ? parsed : undefined
  } catch {
    return undefined
  }
}

async function listProgressFileNames(folder: string): Promise<string[]> {
  try {
    const fileNames = await readdir(folder)
    return fileNames.filter(fileName => fileName.endsWith(PROGRESS_FILE_SUFFIX)).sort()
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
    throw error
  }
}

export async function readBoardSessions(folder: string, nowMs: number): Promise<BoardSession[]> {
  const fileNames = await listProgressFileNames(folder)
  const entries = await Promise.all(fileNames.map(fileName => readSessionEntry(join(folder, fileName))))

  return entries
    .filter(entry => entry !== undefined)
    .filter(entry => nowMs - entry.heartbeatAtMs <= HIDDEN_AFTER_MS)
    .map(entry => ({ ...entry, group: groupOf(entry, nowMs) }))
}
