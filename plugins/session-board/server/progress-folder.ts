import { join } from 'node:path'

const PROGRESS_FOLDER_NAME = 'session-progress'
const CONTEXT_SAVINGS_FOLDER_NAME = 'context-guard'

// session-progress and context-guard keep their own copy of this rule, because a plugin install copies only its own folder; all test the same cases.
function claudeConfigFolderFrom(env: NodeJS.ProcessEnv): string {
  const { CLAUDE_CONFIG_DIR, HOME, USERPROFILE } = env

  if (CLAUDE_CONFIG_DIR) return CLAUDE_CONFIG_DIR
  if (USERPROFILE) return join(USERPROFILE, '.claude')
  if (HOME) return join(HOME, '.claude')
  throw new Error('Set CLAUDE_CONFIG_DIR, USERPROFILE or HOME to find the Claude config folder.')
}

export function progressFolderFrom(env: NodeJS.ProcessEnv): string {
  return join(claudeConfigFolderFrom(env), PROGRESS_FOLDER_NAME)
}

export function contextSavingsFolderFrom(env: NodeJS.ProcessEnv): string {
  return join(claudeConfigFolderFrom(env), CONTEXT_SAVINGS_FOLDER_NAME)
}
