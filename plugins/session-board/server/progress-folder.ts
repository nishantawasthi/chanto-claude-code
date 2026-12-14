import { join } from 'node:path'

const PROGRESS_FOLDER_NAME = 'session-progress'

// session-progress keeps its own copy of this rule, because a plugin install copies only its own folder; both test the same cases.
export function progressFolderFrom(env: NodeJS.ProcessEnv): string {
  const { CLAUDE_CONFIG_DIR, HOME, USERPROFILE } = env

  if (CLAUDE_CONFIG_DIR) return join(CLAUDE_CONFIG_DIR, PROGRESS_FOLDER_NAME)
  if (HOME) return join(HOME, '.claude', PROGRESS_FOLDER_NAME)
  if (USERPROFILE) return join(USERPROFILE, '.claude', PROGRESS_FOLDER_NAME)
  throw new Error('Cannot find the session progress folder: set CLAUDE_CONFIG_DIR, HOME or USERPROFILE')
}
