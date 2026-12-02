import type { EngineInterface } from 'claude-code'

import { entryFreshness, type SessionEntry } from './progress-model'

const PROGRESS_FILE_SUFFIX = '.json'

export type ProgressFilesHost = Pick<EngineInterface, 'env' | 'fs' | 'process'>

async function progressFolder($: ProgressFilesHost): Promise<string> {
  const home = await $.env.get('HOME')
  if (home === undefined) throw new Error('HOME is unset, so the progress folder has no place')

  return `${home}/.claude/session-progress`
}

function parseSessionEntry(text: string): SessionEntry | undefined {
  try {
    const parsed = JSON.parse(text)
    return typeof parsed?.sessionId === 'string' ? parsed : undefined
  } catch {
    return undefined
  }
}

// shortcut: a plain write, since $.fs has no rename; a reader skips a half written file and shows it on the next refresh.
export async function writeSessionEntry($: ProgressFilesHost, entry: SessionEntry): Promise<void> {
  const folder = await progressFolder($)
  await $.fs.write(`${folder}/${entry.sessionId}${PROGRESS_FILE_SUFFIX}`, JSON.stringify(entry))
}

// $.fs has no delete, so the file goes through rm; -f keeps a missing file from failing.
export async function deleteSessionEntry($: ProgressFilesHost, sessionId: string): Promise<void> {
  const folder = await progressFolder($)
  await $.process.run(['rm', '-f', `${folder}/${sessionId}${PROGRESS_FILE_SUFFIX}`])
}

export async function readLiveEntries($: ProgressFilesHost, nowMs: number): Promise<SessionEntry[]> {
  const folder = await progressFolder($)
  if (!(await $.fs.exists(folder))) return []

  const progressFiles = (await $.fs.list(folder)).filter(
    listed => listed.kind === 'file' && listed.name.endsWith(PROGRESS_FILE_SUFFIX),
  )
  const entries = await Promise.all(
    progressFiles.map(async progressFile => {
      const text = await $.fs.read(`${folder}/${progressFile.name}`).catch(() => '')
      return parseSessionEntry(text)
    }),
  )
  const parsedEntries = entries.filter(entry => entry !== undefined)

  const goneEntries = parsedEntries.filter(entry => entryFreshness(entry, nowMs) === 'gone')
  await Promise.all(goneEntries.map(entry => deleteSessionEntry($, entry.sessionId)))

  return parsedEntries.filter(entry => entryFreshness(entry, nowMs) !== 'gone')
}
