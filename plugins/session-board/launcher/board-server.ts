import { spawn } from 'node:child_process'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'

import { BOARD_HOST } from '../shared/board-port.ts'
import { errorMessageOf, hasErrorCode } from '../shared/error-details.ts'
import { readPluginVersion } from '../shared/plugin-version.ts'

const BOARD_IDENTITY_PATH = '/__board/info'
const ASK_TIMEOUT_MS = 1_000
const START_TIMEOUT_MS = 10_000
const STOP_TIMEOUT_MS = 5_000
const POLL_EVERY_MS = 100
const SERVER_PATH = fileURLToPath(new URL('../server/main.ts', import.meta.url))

type BoardIdentity = { version: string, processId: number }
type PortHolder = { kind: 'free' } | { kind: 'other-program' } | { kind: 'no-answer', reason: string } | ({ kind: 'board' } & BoardIdentity)

export const boardAddress = (port: number) => `http://${BOARD_HOST}:${port}`

function isBoardIdentity(answer: unknown): answer is BoardIdentity {
  if (typeof answer !== 'object' || answer === null) return false

  if (!('version' in answer) || !('processId' in answer)) return false

  const { version, processId } = answer
  return typeof version === 'string' && typeof processId === 'number' && Number.isInteger(processId) && processId > 0
}

const isConnectionRefused = (error: unknown) => error instanceof Error && hasErrorCode(error.cause, 'ECONNREFUSED')

export async function askPortHolder(port: number): Promise<PortHolder> {
  try {
    const response = await fetch(`${boardAddress(port)}${BOARD_IDENTITY_PATH}`, { signal: AbortSignal.timeout(ASK_TIMEOUT_MS) })
    // A reply that is not JSON comes from some other program, which the kind below records.
    const answer = await response.json().catch(() => undefined)

    return isBoardIdentity(answer) ? { kind: 'board', version: answer.version, processId: answer.processId } : { kind: 'other-program' }
  } catch (error) {
    if (isConnectionRefused(error)) return { kind: 'free' }

    const cause = error instanceof Error ? (error.cause ?? error) : error
    return { kind: 'no-answer', reason: errorMessageOf(cause) }
  }
}

const noAnswerError = (port: number, reason: string) => new Error(`Asking port ${port} for the board failed: ${reason}. Set BOARD_PORT to another port.`)

async function waitUntil(isDone: () => Promise<boolean>, timeoutMs: number, timeoutMessage: string) {
  const deadlineMs = Date.now() + timeoutMs

  while (Date.now() < deadlineMs) {
    if (await isDone()) return
    await sleep(POLL_EVERY_MS)
  }

  throw new Error(timeoutMessage)
}

async function stopBoard(processId: number, port: number) {
  try {
    process.kill(processId)
  } catch (error) {
    // Another launcher stopped the same old board first.
    if (!hasErrorCode(error, 'ESRCH')) throw error
  }

  const isGone = async () => {
    const holder = await askPortHolder(port)
    if (holder.kind === 'no-answer') return false
    return holder.kind !== 'board' || holder.processId !== processId
  }
  await waitUntil(isGone, STOP_TIMEOUT_MS, `The old board, process ${processId}, still holds port ${port}`)
}

function spawnServer(port: number): number | undefined {
  const server = spawn(process.execPath, [SERVER_PATH], {
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
    env: { ...process.env, BOARD_PORT: String(port) },
  })
  server.unref()

  return server.pid
}

/**
 * Resolves once a board of this plugin's version answers on the port; startedProcessId is set only when this call started one.
 * Throws when another program holds the port or the board does not answer in time.
 */
export async function ensureBoard({ port }: { port: number }): Promise<{ address: string, startedProcessId?: number }> {
  const version = readPluginVersion()
  const holder = await askPortHolder(port)
  if (holder.kind === 'other-program') throw new Error(`Another program answers on port ${port}. Set BOARD_PORT to a free port.`)
  if (holder.kind === 'no-answer') throw noAnswerError(port, holder.reason)
  if (holder.kind === 'board' && holder.version === version) return { address: boardAddress(port) }

  if (holder.kind === 'board') await stopBoard(holder.processId, port)
  const startedProcessId = spawnServer(port)

  // When another launcher started the same version first, this server finds the port taken and exits, and that board answers here.
  const isThisVersionUp = async () => {
    const holderNow = await askPortHolder(port)
    return holderNow.kind === 'board' && holderNow.version === version
  }
  await waitUntil(isThisVersionUp, START_TIMEOUT_MS, `The board did not answer on port ${port}. Run node "${SERVER_PATH}" to see why.`)

  return { address: boardAddress(port), startedProcessId }
}

/** Stops the board that answers on the port, of any version. Throws when another program holds the port or the board does not stop in time. */
export async function stopRunningBoard({ port }: { port: number }): Promise<{ wasRunning: boolean }> {
  const holder = await askPortHolder(port)
  if (holder.kind === 'other-program') throw new Error(`Another program answers on port ${port}, not the board. Set BOARD_PORT to the board's port.`)
  if (holder.kind === 'no-answer') throw noAnswerError(port, holder.reason)
  if (holder.kind === 'free') return { wasRunning: false }

  await stopBoard(holder.processId, port)
  return { wasRunning: true }
}
