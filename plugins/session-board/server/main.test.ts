import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { after, before, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

import { ensureBoard } from '../launcher/board-server.ts'
import { findFreePort, stopProcess, useEmptyConfigFolder } from '../test-support/board-processes.ts'

const runFile = promisify(execFile)
const SERVER_PATH = fileURLToPath(new URL('./main.ts', import.meta.url))

let port: number
let address: string
let startedProcessId: number | undefined

useEmptyConfigFolder()

before(async () => {
  port = await findFreePort()
  const started = await ensureBoard({ port })
  address = started.address
  startedProcessId = started.startedProcessId
})

after(() => stopProcess(startedProcessId))

test('the root address gives the page', async () => {
  const response = await fetch(address)

  assert.equal(response.status, 200)
  assert.match(await response.text(), /<div id="board">/)
})

test('a file the build does not have is not found, never the page in its place', async () => {
  for (const pathname of ['/assets/missing.js', '/assets', '/index.html/missing']) {
    const response = await fetch(`${address}${pathname}`)
    await response.text()

    assert.equal(response.status, 404, pathname)
  }
})

test('an address that cannot be read is refused, and the board keeps answering', async () => {
  const refused = await fetch(`${address}//`)
  await refused.text()
  const page = await fetch(address)
  await page.text()

  assert.deepEqual([refused.status, page.status], [400, 200])
})

test('a server that finds its port taken says so and ends without an error code', async () => {
  const { stderr } = await runFile(process.execPath, [SERVER_PATH], { env: { ...process.env, BOARD_PORT: String(port) } })

  assert.match(stderr, new RegExp(`Port ${port} is already taken`))
})
