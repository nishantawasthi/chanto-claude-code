import { setTimeout as sleep } from 'node:timers/promises'

const CHECK_INTERVAL_MS = 100

function isRunning(processId: number): boolean {
  try {
    process.kill(processId, 0)
    return true
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ESRCH') return false
    throw error
  }
}

export async function hasExitedWithin(processId: number, timeoutMs: number): Promise<boolean> {
  const deadlineMs = Date.now() + timeoutMs

  while (isRunning(processId)) {
    if (Date.now() >= deadlineMs) return false
    await sleep(CHECK_INTERVAL_MS)
  }

  return true
}
