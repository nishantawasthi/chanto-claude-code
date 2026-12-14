import { once } from 'node:events'
import { mkdtempSync } from 'node:fs'
import { createServer, type AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'

const POLL_EVERY_MS = 50
const WAIT_TIMEOUT_MS = 5_000

// Boards started by a test read an empty progress folder, never the real one.
export function useEmptyConfigFolder() {
  process.env.CLAUDE_CONFIG_DIR = mkdtempSync(join(tmpdir(), 'session-board-test-'))
}

export async function findFreePort(): Promise<number> {
  const probe = createServer().listen(0, '127.0.0.1')
  await once(probe, 'listening')
  const { port } = probe.address() as AddressInfo

  probe.close()
  await once(probe, 'close')
  return port
}

export function isRunning(processId: number): boolean {
  try {
    process.kill(processId, 0)
    return true
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM'
  }
}

export function stopProcess(processId: number | undefined) {
  if (processId !== undefined && isRunning(processId)) process.kill(processId)
}

export async function waitUntil(isDone: () => boolean | Promise<boolean>): Promise<boolean> {
  const deadlineMs = Date.now() + WAIT_TIMEOUT_MS

  while (Date.now() < deadlineMs) {
    if (await isDone()) return true
    await sleep(POLL_EVERY_MS)
  }

  return false
}
