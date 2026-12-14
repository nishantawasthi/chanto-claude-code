import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { after, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

import { askPortHolder } from '../launcher/board-server.mjs'
import { findFreePort, stopProcess, useEmptyConfigFolder } from '../test-support/board-processes.ts'

const runFile = promisify(execFile)
const LAUNCHER_PATH = fileURLToPath(new URL('./ensure-board.mjs', import.meta.url))
const startedProcessIds: number[] = []

useEmptyConfigFolder()
after(() => startedProcessIds.forEach(stopProcess))

test('the launcher prints the address, and a second run keeps the same server', async () => {
  const port = await findFreePort()
  const env = { ...process.env, BOARD_PORT: String(port) }

  const first = await runFile(process.execPath, [LAUNCHER_PATH], { env })
  const firstHolder = await askPortHolder(port)
  if (firstHolder.kind === 'board') startedProcessIds.push(firstHolder.processId)
  const second = await runFile(process.execPath, [LAUNCHER_PATH], { env })

  assert.equal(first.stdout, `Session board: http://127.0.0.1:${port}\n`)
  assert.equal(second.stdout, first.stdout)
  assert.deepEqual(await askPortHolder(port), firstHolder)
})
