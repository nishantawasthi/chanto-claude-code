import { existsSync } from 'node:fs'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'

import { autostartFlagPath } from '../launcher/autostart-flag.mjs'

const [pluginDataFolder, choice = ''] = process.argv.slice(2)

/** @param {string} flagPath */
async function turnOn(flagPath) {
  await mkdir(dirname(flagPath), { recursive: true })
  await writeFile(flagPath, '')
  console.log('Auto-start is on: the session board starts with each new Claude Code session.')
}

/** @param {string} flagPath */
async function turnOff(flagPath) {
  await rm(flagPath, { force: true })
  console.log('Auto-start is off: start the session board with /session-board:board.')
}

/** @param {string} flagPath */
function showState(flagPath) {
  const state = existsSync(flagPath) ? 'on' : 'off'
  console.log(`Auto-start is ${state}. Change it with /session-board:autostart on or /session-board:autostart off.`)
}

try {
  const flagPath = autostartFlagPath(pluginDataFolder)

  if (choice === 'on') await turnOn(flagPath)
  else if (choice === 'off') await turnOff(flagPath)
  else showState(flagPath)
} catch (error) {
  console.error(`Auto-start did not change: ${/** @type {Error} */ (error).message}`)
  process.exitCode = 1
}
