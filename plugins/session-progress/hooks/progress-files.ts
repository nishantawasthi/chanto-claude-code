import type { EngineInterface } from 'claude-code'

import { STEP_STATES, type SessionEntry } from './progress-model'

const PROGRESS_FILE_SUFFIX = '.json'
const GONE_AFTER_MS = 10 * 60_000

export type ProgressFilesHost = Pick<EngineInterface, 'env' | 'fs' | 'process'>

type ListedProgressFile = { name: string; kind: string; mtimeMs: number }

function isProgressFile(listedFile: ListedProgressFile): boolean {
  return listedFile.kind === 'file' && listedFile.name.endsWith(PROGRESS_FILE_SUFFIX)
}

async function progressFolder($: ProgressFilesHost): Promise<string> {
  const home = await $.env.get('HOME')
  if (home === undefined) throw new Error('HOME is unset, so the progress folder has no place')

  return `${home}/.claude/session-progress`
}

// $.fs has no delete, so the file goes through rm; -f keeps a missing file from failing.
async function deleteProgressFile($: ProgressFilesHost, folder: string, fileName: string): Promise<void> {
  await $.process.run(['rm', '-f', `${folder}/${fileName}`])
}

// shortcut: a plain write, since $.fs has no rename; a reader skips a half written file and shows it on the next refresh.
export async function writeSessionEntry($: ProgressFilesHost, entry: SessionEntry): Promise<void> {
  const folder = await progressFolder($)
  await $.fs.write(`${folder}/${entry.sessionId}${PROGRESS_FILE_SUFFIX}`, JSON.stringify(entry))
}

function parseHeartbeatAtMs(text: string): number | undefined {
  try {
    const { heartbeatAtMs } = JSON.parse(text) as { heartbeatAtMs?: unknown }
    return typeof heartbeatAtMs === 'number' && Number.isFinite(heartbeatAtMs) ? heartbeatAtMs : undefined
  } catch {
    return undefined
  }
}

async function lastSignOfLifeMs($: ProgressFilesHost, folder: string, listedFile: ListedProgressFile): Promise<number> {
  const text = await $.fs.read(`${folder}/${listedFile.name}`).catch(() => '')

  return parseHeartbeatAtMs(text) ?? listedFile.mtimeMs
}

export async function deleteGoneEntries($: ProgressFilesHost, keptSessionId: string, nowMs: number): Promise<void> {
  const folder = await progressFolder($)
  const keptFileName = `${keptSessionId}${PROGRESS_FILE_SUFFIX}`
  const otherProgressFiles = (await $.fs.list(folder).catch(() => [])).filter(
    listedFile => isProgressFile(listedFile) && listedFile.name !== keptFileName,
  )

  const goneFlags = await Promise.all(
    otherProgressFiles.map(async listedFile => nowMs - (await lastSignOfLifeMs($, folder, listedFile)) > GONE_AFTER_MS),
  )
  const goneFiles = otherProgressFiles.filter((_, index) => goneFlags[index])

  await Promise.all(goneFiles.map(goneFile => deleteProgressFile($, folder, goneFile.name)))
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isProgressStep(step: unknown): boolean {
  return isRecord(step) && typeof step.title === 'string' && typeof step.state === 'string' && STEP_STATES.includes(step.state)
}

function isRunningAgent(agent: unknown): boolean {
  return (
    isRecord(agent) &&
    typeof agent.id === 'string' &&
    typeof agent.agentType === 'string' &&
    typeof agent.description === 'string' &&
    typeof agent.startedAtMs === 'number'
  )
}

// A half written or malformed file is left out until the next read.
function parseSessionEntry(text: string): SessionEntry | undefined {
  try {
    const candidate = JSON.parse(text) as Partial<SessionEntry> | null
    const isSessionEntry =
      typeof candidate?.sessionId === 'string' &&
      typeof candidate.sessionName === 'string' &&
      typeof candidate.heartbeatAtMs === 'number' &&
      Array.isArray(candidate.steps) &&
      candidate.steps.every(isProgressStep) &&
      Array.isArray(candidate.agents) &&
      candidate.agents.every(isRunningAgent)
    return isSessionEntry ? (candidate as SessionEntry) : undefined
  } catch {
    return undefined
  }
}

export async function readSessionEntries($: ProgressFilesHost): Promise<SessionEntry[]> {
  const folder = await progressFolder($)
  const progressFiles = (await $.fs.list(folder).catch(() => [])).filter(isProgressFile)
  const texts = await Promise.all(progressFiles.map(listedFile => $.fs.read(`${folder}/${listedFile.name}`).catch(() => '')))

  return texts.map(parseSessionEntry).filter(entry => entry !== undefined)
}

export async function deleteSessionEntry($: ProgressFilesHost, sessionId: string): Promise<void> {
  await deleteProgressFile($, await progressFolder($), `${sessionId}${PROGRESS_FILE_SUFFIX}`)
}
