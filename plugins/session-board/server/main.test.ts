import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'

import { ensureBoard } from '../launcher/board-server.ts'
import { findFreePort, stopProcess, useEmptyConfigFolder } from '../test-support/board-processes.ts'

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
