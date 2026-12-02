import type { EngineInterface } from 'claude-code'

import type { SessionEntry } from './progress-model'

const PROGRESS_FILE_SUFFIX = '.json'
const GONE_AFTER_MS = 10 * 60_000

export type ProgressFilesHost = Pick<EngineInterface, 'env' | 'fs' | 'process'>

type ListedProgressFile = { name: string; mtimeMs: number }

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
    listedFile => listedFile.kind === 'file' && listedFile.name.endsWith(PROGRESS_FILE_SUFFIX) && listedFile.name !== keptFileName,
  )

  const goneFlags = await Promise.all(
    otherProgressFiles.map(async listedFile => nowMs - (await lastSignOfLifeMs($, folder, listedFile)) > GONE_AFTER_MS),
  )
  const goneFiles = otherProgressFiles.filter((_, index) => goneFlags[index])

  await Promise.all(goneFiles.map(goneFile => deleteProgressFile($, folder, goneFile.name)))
}

export async function deleteSessionEntry($: ProgressFilesHost, sessionId: string): Promise<void> {
  await deleteProgressFile($, await progressFolder($), `${sessionId}${PROGRESS_FILE_SUFFIX}`)
}
