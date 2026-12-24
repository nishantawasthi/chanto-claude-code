import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createServer, type AddressInfo } from 'node:net'
import { after, test } from 'node:test'

import { readPluginVersion } from '../shared/plugin-version.ts'
import { findFreePort, isRunning, stopProcess, useEmptyConfigFolder, waitUntil } from '../test-support/board-processes.ts'
import { askPortHolder, ensureBoard, stopRunningBoard } from './board-server.ts'

const OLD_VERSION = '0.0.1'
const startedProcessIds: (number | undefined)[] = []

useEmptyConfigFolder()
after(() => startedProcessIds.forEach(stopProcess))

async function startFakeServer(port: number, answerScript: string) {
  const script = `require('node:http').createServer((request, response) => response.end(${answerScript})).listen(${port}, '127.0.0.1', () => console.log('listening'))`
  const fakeServer = spawn(process.execPath, ['-e', script], { stdio: ['ignore', 'pipe', 'inherit'] })
  startedProcessIds.push(fakeServer.pid)

  await once(fakeServer.stdout, 'data')
  return fakeServer
}

test('two launchers at once leave one server', async () => {
  const port = await findFreePort()

  const launches = await Promise.all([ensureBoard({ port }), ensureBoard({ port })])
  const launchedIds = launches.map(({ startedProcessId }) => startedProcessId).filter(processId => processId !== undefined)
  startedProcessIds.push(...launchedIds)

  const holder = await askPortHolder(port)
  assert.equal(holder.kind, 'board')
  const isOneLeft = await waitUntil(() => launchedIds.filter(isRunning).join() === String(holder.processId))
  assert.ok(isOneLeft, `started ${launchedIds.join(', ')}, still running: ${launchedIds.filter(isRunning).join(', ')}`)
})

test('a board of another version is replaced by this version', async () => {
  const port = await findFreePort()
  const oldBoard = await startFakeServer(port, `JSON.stringify({ version: '${OLD_VERSION}', processId: process.pid })`)
  const oldBoardExit = once(oldBoard, 'exit')

  const { startedProcessId } = await ensureBoard({ port })
  startedProcessIds.push(startedProcessId)

  assert.deepEqual(await askPortHolder(port), { kind: 'board', version: readPluginVersion(), processId: startedProcessId })
  await oldBoardExit
})

test('an answer with a process id that is not positive is another program, never a board to stop', async () => {
  for (const processId of [-1, 0]) {
    const port = await findFreePort()
    await startFakeServer(port, `JSON.stringify({ version: '${OLD_VERSION}', processId: ${processId} })`)

    assert.deepEqual(await askPortHolder(port), { kind: 'other-program' }, `processId ${processId}`)
  }
})

test('a board of this version is left alone', async () => {
  const port = await findFreePort()
  const first = await ensureBoard({ port })
  startedProcessIds.push(first.startedProcessId)

  const second = await ensureBoard({ port })

  assert.equal(second.startedProcessId, undefined)
  assert.deepEqual(await askPortHolder(port), { kind: 'board', version: readPluginVersion(), processId: first.startedProcessId })
})

test('another program on the port is reported, not stopped', async () => {
  const port = await findFreePort()
  const otherProgram = await startFakeServer(port, `'hello'`)

  await assert.rejects(ensureBoard({ port }), /Another program answers on port/)
  assert.ok(otherProgram.pid !== undefined && isRunning(otherProgram.pid))
})

test('a port that takes the connection but gives no HTTP answer is reported with the reason', async t => {
  const silentProgram = createServer(socket => socket.destroy()).listen(0, '127.0.0.1')
  t.after(() => silentProgram.close())
  await once(silentProgram, 'listening')
  const { port } = silentProgram.address() as AddressInfo // A server listening on a TCP port always has an AddressInfo.

  const reasonPattern = new RegExp(`Asking port ${port} for the board failed: (?!fetch failed).+`)
  await assert.rejects(ensureBoard({ port }), reasonPattern)
  await assert.rejects(stopRunningBoard({ port }), reasonPattern)
})

test('stop ends a running board and frees its port', async () => {
  const port = await findFreePort()
  const { startedProcessId } = await ensureBoard({ port })
  startedProcessIds.push(startedProcessId)

  assert.deepEqual(await stopRunningBoard({ port }), { wasRunning: true })
  assert.deepEqual(await askPortHolder(port), { kind: 'free' })
})

test('stop with no board on the port reports that none was running', async () => {
  const port = await findFreePort()

  assert.deepEqual(await stopRunningBoard({ port }), { wasRunning: false })
})

test('stop leaves another program on the port running', async () => {
  const port = await findFreePort()
  const otherProgram = await startFakeServer(port, `'hello'`)

  await assert.rejects(stopRunningBoard({ port }), /Another program answers on port/)
  assert.ok(otherProgram.pid !== undefined && isRunning(otherProgram.pid))
})
