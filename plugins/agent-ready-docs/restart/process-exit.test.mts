import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { test } from 'node:test'

import { hasExitedWithin } from './process-exit.ts'

const WAITS_FOR_INPUT = 'process.stdin.resume()'

async function startProgram() {
  const program = spawn(process.execPath, ['-e', WAITS_FOR_INPUT], { stdio: ['pipe', 'ignore', 'ignore'] })
  await once(program, 'spawn')
  assert.ok(program.pid)

  return { program, processId: program.pid }
}

test('a program that ends in time counts as exited', async () => {
  const { program, processId } = await startProgram()

  const exitCheck = hasExitedWithin(processId, 30_000)
  program.stdin.end()

  assert.equal(await exitCheck, true)
})

test('a program that keeps running past the limit does not count as exited', async () => {
  const { program, processId } = await startProgram()

  assert.equal(await hasExitedWithin(processId, 0), false)

  program.kill()
})
