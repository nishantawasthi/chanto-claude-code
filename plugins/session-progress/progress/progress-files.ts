import type { EngineInterface } from 'claude-code'

import { STEP_STATES, type SessionEntry } from './progress-model'

const PROGRESS_FILE_SUFFIX = '.json'
// Ends past the progress suffix, so neither this plugin nor the session board lists a file still being written.
const WRITING_FILE_SUFFIX = `${PROGRESS_FILE_SUFFIX}.writing`
const GONE_AFTER_MS = 10 * 60_000
const CLAUDE_FOLDER_NAME = '.claude'
const PROGRESS_FOLDER_NAME = 'session-progress'
const MISSING_FILE_CODE = /\bENOENT\b/

export type ProgressFilesHost = Pick<EngineInterface, 'env' | 'fs'>

export type ProgressFolderEnvironment = { CLAUDE_CONFIG_DIR?: string; HOME?: string; USERPROFILE?: string }

type ListedProgressFile = { name: string; kind: string; mtimeMs: number }

function isProgressFile(listedFile: ListedProgressFile): boolean {
  return listedFile.kind === 'file' && listedFile.name.endsWith(PROGRESS_FILE_SUFFIX)
}

function isWritingFile(listedFile: ListedProgressFile): boolean {
  return listedFile.kind === 'file' && listedFile.name.endsWith(WRITING_FILE_SUFFIX)
}

// Hooks run without Node, so there is no path.join; a folder written with backslashes is a Windows one and keeps them.
function joinPath(folder: string, ...names: string[]): string {
  const separator = folder.includes('\\') && !folder.includes('/') ? '\\' : '/'
  const trimmedFolder = folder.replace(/[\\/]+$/, '')

  return [trimmedFolder, ...names].join(separator)
}

function isSet(value: string | undefined): value is string {
  return value !== undefined && value !== ''
}

// session-board keeps a copy of this rule, because an install copies only its own plugin folder; both test the same cases.
export function progressFolder({ CLAUDE_CONFIG_DIR, HOME, USERPROFILE }: ProgressFolderEnvironment): string {
  if (isSet(CLAUDE_CONFIG_DIR)) return joinPath(CLAUDE_CONFIG_DIR, PROGRESS_FOLDER_NAME)
  if (isSet(USERPROFILE)) return joinPath(USERPROFILE, CLAUDE_FOLDER_NAME, PROGRESS_FOLDER_NAME)
  if (isSet(HOME)) return joinPath(HOME, CLAUDE_FOLDER_NAME, PROGRESS_FOLDER_NAME)

  throw new Error('Set CLAUDE_CONFIG_DIR, USERPROFILE or HOME to find the progress folder.')
}

async function readProgressFolder($: ProgressFilesHost): Promise<string> {
  const [CLAUDE_CONFIG_DIR, HOME, USERPROFILE] = await Promise.all([
    $.env.get('CLAUDE_CONFIG_DIR'),
    $.env.get('HOME'),
    $.env.get('USERPROFILE'),
  ])

  return progressFolder({ CLAUDE_CONFIG_DIR, HOME, USERPROFILE })
}

function isMissingFileError(error: unknown): boolean {
  return error instanceof Error && MISSING_FILE_CODE.test(error.message)
}

function answerWhenMissing<Answer>(answer: Answer): (error: unknown) => Answer {
  return error => {
    if (!isMissingFileError(error)) throw error

    return answer
  }
}

function listProgressFolder($: ProgressFilesHost, folder: string): Promise<ListedProgressFile[]> {
  return $.fs.list(folder).catch(answerWhenMissing<ListedProgressFile[]>([]))
}

async function deleteFileIfPresent($: ProgressFilesHost, folder: string, fileName: string): Promise<void> {
  await $.fs.remove(joinPath(folder, fileName)).catch(answerWhenMissing(undefined))
}

// The rename stays inside the progress folder, because a rename across volumes fails on Windows.
export async function writeSessionEntry($: ProgressFilesHost, entry: SessionEntry): Promise<void> {
  const folder = await readProgressFolder($)
  const writingPathOfThisSave = joinPath(folder, `${entry.sessionId}.${crypto.randomUUID()}${WRITING_FILE_SUFFIX}`)

  await $.fs.write(writingPathOfThisSave, JSON.stringify(entry))
  await $.fs.rename(writingPathOfThisSave, joinPath(folder, `${entry.sessionId}${PROGRESS_FILE_SUFFIX}`))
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
  const text = await $.fs.read(joinPath(folder, listedFile.name)).catch(() => '')

  return parseHeartbeatAtMs(text) ?? listedFile.mtimeMs
}

export async function deleteGoneEntries($: ProgressFilesHost, keptSessionId: string, nowMs: number): Promise<void> {
  const folder = await readProgressFolder($)
  const keptFileName = `${keptSessionId}${PROGRESS_FILE_SUFFIX}`
  const listedFiles = await listProgressFolder($, folder)
  const otherProgressFiles = listedFiles.filter(listedFile => isProgressFile(listedFile) && listedFile.name !== keptFileName)

  const goneFlags = await Promise.all(
    otherProgressFiles.map(async listedFile => nowMs - (await lastSignOfLifeMs($, folder, listedFile)) > GONE_AFTER_MS),
  )
  const goneProgressFiles = otherProgressFiles.filter((_, index) => goneFlags[index])
  const leftWritingFiles = listedFiles.filter(listedFile => isWritingFile(listedFile) && nowMs - listedFile.mtimeMs > GONE_AFTER_MS)

  await Promise.all([...goneProgressFiles, ...leftWritingFiles].map(goneFile => deleteFileIfPresent($, folder, goneFile.name)))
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

function isSessionWait(wait: unknown): boolean {
  return isRecord(wait) && (wait.kind === 'permission' || wait.kind === 'question') && typeof wait.sinceMs === 'number'
}

function isNumber(field: unknown): boolean {
  return typeof field === 'number'
}

function isUserRequest(request: unknown): boolean {
  return isRecord(request) && typeof request.ask === 'string' && isNumber(request.sinceMs)
}

function isAbsentOr(field: unknown, isValid: (field: unknown) => boolean): boolean {
  return field === undefined || isValid(field)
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
      candidate.agents.every(isRunningAgent) &&
      isAbsentOr(candidate.waitingOn, isSessionWait) &&
      isAbsentOr(candidate.needsYou, isUserRequest) &&
      [candidate.blockedSinceMs, candidate.startedAtMs, candidate.currentStepSinceMs].every(atMs => isAbsentOr(atMs, isNumber))
    return isSessionEntry ? (candidate as SessionEntry) : undefined
  } catch {
    return undefined
  }
}

export async function readSessionEntries($: ProgressFilesHost): Promise<SessionEntry[]> {
  const folder = await readProgressFolder($)
  const progressFiles = (await listProgressFolder($, folder)).filter(isProgressFile)
  const texts = await Promise.all(
    progressFiles.map(listedFile => $.fs.read(joinPath(folder, listedFile.name)).catch(answerWhenMissing(''))),
  )

  return texts.map(parseSessionEntry).filter(entry => entry !== undefined)
}

export async function deleteSessionEntry($: ProgressFilesHost, sessionId: string): Promise<void> {
  await deleteFileIfPresent($, await readProgressFolder($), `${sessionId}${PROGRESS_FILE_SUFFIX}`)
}
