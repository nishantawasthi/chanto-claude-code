import { join } from 'node:path'

const FLAG_FILE_NAME = 'autostart-on'

/** The flag lives in the plugin's data folder, which survives plugin updates. Throws when that folder is not given. */
export function autostartFlagPath(pluginDataFolder: string | undefined): string {
  if (!pluginDataFolder) throw new Error('The plugin data folder is unknown: CLAUDE_PLUGIN_DATA is not set')

  return join(pluginDataFolder, FLAG_FILE_NAME)
}
