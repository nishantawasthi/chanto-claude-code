import type { EngineInterface } from 'claude-code'

import { entryFreshness, isProgressStep, type RunningAgent, type SessionEntry } from './progress-model'

const PROGRESS_FILE_SUFFIX = '.json'

export type ProgressFilesHost = Pick<EngineInterface, 'env' | 'fs' | 'process'>

type ProgressFile = { fileName: string; entry: SessionEntry }

async function progressFolder($: ProgressFilesHost): Promise<string> {
  const home = await $.env.get('HOME')
  if (home === undefined) throw new Error('HOME is unset, so the progress folder has no place')

  return `${home}/.claude/session-progress`
}

function isRunningAgent(candidate: unknown): candidate is RunningAgent {
  if (typeof candidate !== 'object' || candidate === null) return false

  const { id, agentType, startedAtMs } = candidate as Partial<Record<keyof RunningAgent, unknown>>

  return typeof id === 'string' && typeof agentType === 'string' && typeof startedAtMs === 'number' && Number.isFinite(startedAtMs)
}

function isSessionEntry(candidate: unknown): candidate is SessionEntry {
  if (typeof candidate !== 'object' || candidate === null) return false

  const { sessionId, steps, agents, heartbeatAtMs } = candidate as Partial<Record<keyof SessionEntry, unknown>>

  return (
    typeof sessionId === 'string' &&
    Array.isArray(steps) &&
    steps.every(isProgressStep) &&
    Array.isArray(agents) &&
    agents.every(isRunningAgent) &&
    typeof heartbeatAtMs === 'number' &&
    Number.isFinite(heartbeatAtMs)
  )
}

function parseSessionEntry(text: string): SessionEntry | undefined {
  try {
    const storedEntry: unknown = JSON.parse(text)
    return isSessionEntry(storedEntry) ? storedEntry : undefined
  } catch {
    return undefined
  }
}

// $.fs has no delete, so the file goes through rm; -f keeps a missing file from failing.
async function deleteProgressFile($: ProgressFilesHost, folder: string, fileName: string): Promise<void> {
  await $.process.run(['rm', '-f', `${folder}/${fileName}`])
}

async function readProgressFile($: ProgressFilesHost, folder: string, fileName: string): Promise<ProgressFile | undefined> {
  const text = await $.fs.read(`${folder}/${fileName}`).catch(() => '')
  const entry = parseSessionEntry(text)

  return entry && { fileName, entry }
}

// shortcut: a plain write, since $.fs has no rename; a reader skips a half written file and shows it on the next refresh.
export async function writeSessionEntry($: ProgressFilesHost, entry: SessionEntry): Promise<void> {
  const folder = await progressFolder($)
  await $.fs.write(`${folder}/${entry.sessionId}${PROGRESS_FILE_SUFFIX}`, JSON.stringify(entry))
}

export async function deleteSessionEntry($: ProgressFilesHost, sessionId: string): Promise<void> {
  await deleteProgressFile($, await progressFolder($), `${sessionId}${PROGRESS_FILE_SUFFIX}`)
}

export async function readLiveEntries($: ProgressFilesHost, nowMs: number): Promise<SessionEntry[]> {
  const folder = await progressFolder($)
  if (!(await $.fs.exists(folder))) return []

  const progressFileNames = (await $.fs.list(folder))
    .filter(listedFile => listedFile.kind === 'file' && listedFile.name.endsWith(PROGRESS_FILE_SUFFIX))
    .map(listedFile => listedFile.name)
  const progressFiles = (await Promise.all(progressFileNames.map(fileName => readProgressFile($, folder, fileName)))).filter(
    progressFile => progressFile !== undefined,
  )

  const goneFiles = progressFiles.filter(({ entry }) => entryFreshness(entry, nowMs) === 'gone')
  await Promise.all(goneFiles.map(({ fileName }) => deleteProgressFile($, folder, fileName)))

  return progressFiles.map(({ entry }) => entry).filter(entry => entryFreshness(entry, nowMs) !== 'gone')
}
