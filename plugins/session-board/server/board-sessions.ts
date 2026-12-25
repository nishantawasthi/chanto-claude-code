import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'

import { AGENT_OUTCOMES, type BoardSession, HIDDEN_AFTER_MS, type SessionEntry, type SessionGroup, STALE_AFTER_MS, STEP_STATES } from '../shared/board-session.ts'
import { errorMessageOf, hasErrorCode } from '../shared/error-details.ts'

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
  return isRecord(step) && typeof step.title === 'string' && STEP_STATES.some(state => state === step.state)
}

function isRunningAgent(agent: unknown): boolean {
  return isRecord(agent) && typeof agent.id === 'string' && typeof agent.agentType === 'string' && typeof agent.description === 'string' && typeof agent.startedAtMs === 'number'
}

function isFinishedAgent(agent: unknown): boolean {
  return isRecord(agent) && isRunningAgent(agent) && typeof agent.finishedAtMs === 'number' && AGENT_OUTCOMES.some(outcome => outcome === agent.outcome)
}

function isSessionWait(wait: unknown): boolean {
  return isRecord(wait) && (wait.kind === 'permission' || wait.kind === 'question') && typeof wait.sinceMs === 'number'
}

function isUserRequest(request: unknown): boolean {
  return isRecord(request) && typeof request.ask === 'string' && typeof request.sinceMs === 'number'
}

function isEndedTurn(turn: unknown): boolean {
  return isRecord(turn) && typeof turn.endedAtMs === 'number' && typeof turn.isAnswered === 'boolean'
}

const isAbsentOr = (type: 'string' | 'number', field: unknown) => field === undefined || typeof field === type

function isSessionEntry(parsed: unknown): parsed is SessionEntry {
  if (!isRecord(parsed)) return false

  const { sessionId, sessionName, isBusy, heartbeatAtMs, steps, agents, finishedAgents, waitingOn, needsYou, lastTurn } = parsed
  const hasIdentity = typeof sessionId === 'string' && typeof sessionName === 'string'
  const hasLiveness = typeof isBusy === 'boolean' && typeof heartbeatAtMs === 'number'
  const hasSteps = Array.isArray(steps) && steps.every(isProgressStep)
  const hasAgents = Array.isArray(agents) && agents.every(isRunningAgent)
  const hasFinishedAgents = finishedAgents === undefined || (Array.isArray(finishedAgents) && finishedAgents.every(isFinishedAgent))
  const hasKnownWait = waitingOn === undefined || isSessionWait(waitingOn)
  const hasKnownRequest = needsYou === undefined || isUserRequest(needsYou)
  const hasLastTurn = lastTurn === undefined || isEndedTurn(lastTurn)
  const hasOptionalTexts = [parsed.task, parsed.tmuxTarget, parsed.rexBlock].every(field => isAbsentOr('string', field))
  const hasOptionalTimes = [parsed.finishedAtMs, parsed.blockedSinceMs, parsed.startedAtMs, parsed.currentStepSinceMs].every(field => isAbsentOr('number', field))

  return hasIdentity && hasLiveness && hasSteps && hasAgents && hasFinishedAgents && hasKnownWait && hasKnownRequest && hasLastTurn && hasOptionalTexts && hasOptionalTimes
}

const loggedSkipPaths = new Set<string>()

function logFirstSkip(filePath: string, reason: string) {
  if (!loggedSkipPaths.has(filePath)) console.error(`Could not read ${filePath} for the board: ${reason}`)
  loggedSkipPaths.add(filePath)
}

const lastReadEntries = new Map<string, SessionEntry>()

/** A file that is there but cannot be read, such as one an older session-progress is still writing, gives the entry it held at the last read. */
async function readSessionEntry(filePath: string): Promise<SessionEntry | undefined> {
  try {
    const parsed: unknown = JSON.parse(await readFile(filePath, 'utf8'))
    if (!isSessionEntry(parsed)) throw new Error('it does not have the shape of a session entry')

    loggedSkipPaths.delete(filePath)
    lastReadEntries.set(filePath, parsed)
    return parsed
  } catch (error) {
    if (hasErrorCode(error, 'ENOENT')) {
      lastReadEntries.delete(filePath)
      return undefined
    }

    const isHalfWritten = error instanceof SyntaxError
    if (!isHalfWritten) logFirstSkip(filePath, errorMessageOf(error))
    return lastReadEntries.get(filePath)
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
  const { waitingOn, needsYou, ...heardEntry } = entry
  const openNeeds = hasGoneQuiet(entry, nowMs) ? {} : { waitingOn, needsYou }

  return { ...heardEntry, ...openNeeds, group: groupOf(entry, nowMs) }
}

export async function readBoardSessions(folder: string, nowMs: number): Promise<BoardSession[]> {
  const fileNames = await listProgressFileNames(folder)
  const entries = await Promise.all(fileNames.map(fileName => readSessionEntry(join(folder, fileName))))

  return entries
    .filter(entry => entry !== undefined)
    .filter(entry => nowMs - entry.heartbeatAtMs <= HIDDEN_AFTER_MS)
    .map(entry => boardSessionOf(entry, nowMs))
}
