import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

import { askPortHolder } from '../launcher/board-server.mjs'
import { findFreePort, stopProcess, useEmptyConfigFolder } from '../test-support/board-processes.ts'

const runFile = promisify(execFile)
const HOOK_PATH = fileURLToPath(new URL('./start-board-if-autostart.mjs', import.meta.url))
const AUTOSTART_PATH = fileURLToPath(new URL('../launcher/autostart.mjs', import.meta.url))
const startedProcessIds: number[] = []

useEmptyConfigFolder()
after(() => startedProcessIds.forEach(stopProcess))

async function runSessionStartHook(pluginDataFolder: string, port: number) {
  return runFile(process.execPath, [HOOK_PATH], { env: { ...process.env, CLAUDE_PLUGIN_DATA: pluginDataFolder, BOARD_PORT: String(port) } })
}

test('with auto-start off the session start hook starts nothing', async () => {
  const pluginDataFolder = mkdtempSync(join(tmpdir(), 'session-board-data-'))
  const port = await findFreePort()

  const { stdout } = await runSessionStartHook(pluginDataFolder, port)

  assert.equal(stdout, '')
  assert.deepEqual(await askPortHolder(port), { kind: 'free' })
})

test('after autostart on the hook starts the board without printing', async () => {
  const pluginDataFolder = join(mkdtempSync(join(tmpdir(), 'session-board-data-')), 'not-made-yet')
  const port = await findFreePort()
  await runFile(process.execPath, [AUTOSTART_PATH, pluginDataFolder, 'on'])

  const { stdout } = await runSessionStartHook(pluginDataFolder, port)
  const holder = await askPortHolder(port)
  if (holder.kind === 'board') startedProcessIds.push(holder.processId)

  assert.equal(stdout, '')
  assert.equal(holder.kind, 'board')
})

test('autostart off turns the hook back to starting nothing', async () => {
  const pluginDataFolder = mkdtempSync(join(tmpdir(), 'session-board-data-'))
  const port = await findFreePort()
  await runFile(process.execPath, [AUTOSTART_PATH, pluginDataFolder, 'on'])
  await runFile(process.execPath, [AUTOSTART_PATH, pluginDataFolder, 'off'])

  await runSessionStartHook(pluginDataFolder, port)

  assert.deepEqual(await askPortHolder(port), { kind: 'free' })
})
