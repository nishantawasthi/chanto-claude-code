import { existsSync } from 'node:fs'

import { boardPortFrom } from '../shared/board-port.ts'
import { errorMessageOf } from '../shared/error-details.ts'
import { autostartFlagPath } from '../launcher/autostart-flag.ts'
import { ensureBoard } from '../launcher/board-server.ts'

// SessionStart adds what a hook prints to the model's context, so this stays silent unless the start fails.
try {
  if (existsSync(autostartFlagPath(process.env.CLAUDE_PLUGIN_DATA))) await ensureBoard({ port: boardPortFrom(process.env) })
} catch (error) {
  console.error(`The session board did not start: ${errorMessageOf(error)}`)
  process.exitCode = 1
}
