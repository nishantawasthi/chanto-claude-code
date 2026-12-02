import type { EngineInterface } from 'claude-code'

import type { SessionEntry } from './progress-model'

const PROGRESS_FILE_SUFFIX = '.json'

export type ProgressFilesHost = Pick<EngineInterface, 'env' | 'fs' | 'process'>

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

export async function deleteSessionEntry($: ProgressFilesHost, sessionId: string): Promise<void> {
  await deleteProgressFile($, await progressFolder($), `${sessionId}${PROGRESS_FILE_SUFFIX}`)
}
