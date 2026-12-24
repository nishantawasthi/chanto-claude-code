import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'

import { type BoardSession, HIDDEN_AFTER_MS, type SessionEntry, type SessionGroup, STALE_AFTER_MS, STEP_STATES } from '../shared/board-session.ts'
import { hasErrorCode } from '../shared/error-details.ts'

export { HIDDEN_AFTER_MS, STALE_AFTER_MS }

const PROGRESS_FILE_SUFFIX = '.json'

const hasGoneQuiet = (entry: SessionEntry, nowMs: number) => nowMs - entry.heartbeatAtMs > STALE_AFTER_MS

export function groupOf(entry: SessionEntry, nowMs: number): SessionGroup {
  const isDone = entry.steps.length > 0 && entry.steps.every(step => step.state === 'done')
  const isWorking = entry.isBusy || entry.agents.length > 0

  if (isDone) return 'done'
  if (hasGoneQuiet(entry, nowMs)) return 'stale'
  if (isWorking) return 'working'
  return 'idle'
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null

function isProgressStep(step: unknown): boolean {
  return isRecord(step) && typeof step.title === 'string' && STEP_STATES.includes(step.state as never)
}

function isRunningAgent(agent: unknown): boolean {
  return isRecord(agent) && typeof agent.id === 'string' && typeof agent.agentType === 'string' && typeof agent.description === 'string' && typeof agent.startedAtMs === 'number'
}

function isSessionWait(wait: unknown): boolean {
  return isRecord(wait) && (wait.kind === 'permission' || wait.kind === 'question') && typeof wait.sinceMs === 'number'
}

function isSessionEntry(parsed: unknown): parsed is SessionEntry {
  if (!isRecord(parsed)) return false

  const { sessionId, heartbeatAtMs, steps, agents, blockedSinceMs, waitingOn } = parsed
  const hasSteps = Array.isArray(steps) && steps.every(isProgressStep)
  const hasAgents = Array.isArray(agents) && agents.every(isRunningAgent)
  const hasKnownWaits = (blockedSinceMs === undefined || typeof blockedSinceMs === 'number') && (waitingOn === undefined || isSessionWait(waitingOn))

  return typeof sessionId === 'string' && typeof heartbeatAtMs === 'number' && hasSteps && hasAgents && hasKnownWaits
}

// Older session-progress versions write in place, so a half written file can still appear: it is skipped and read again next time.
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
    if (hasErrorCode(error, 'ENOENT')) return []
    throw error
  }
}

function boardSessionOf(entry: SessionEntry, nowMs: number): BoardSession {
  const waitingOn = hasGoneQuiet(entry, nowMs) ? undefined : entry.waitingOn

  return { ...entry, waitingOn, group: groupOf(entry, nowMs) }
}

export async function readBoardSessions(folder: string, nowMs: number): Promise<BoardSession[]> {
  const fileNames = await listProgressFileNames(folder)
  const entries = await Promise.all(fileNames.map(fileName => readSessionEntry(join(folder, fileName))))

  return entries
    .filter(entry => entry !== undefined)
    .filter(entry => nowMs - entry.heartbeatAtMs <= HIDDEN_AFTER_MS)
    .map(entry => boardSessionOf(entry, nowMs))
}
