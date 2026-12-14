import { spawn } from 'node:child_process'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'

import { BOARD_HOST } from '../shared/board-port.mjs'
import { readPluginVersion } from '../shared/plugin-version.mjs'

const BOARD_IDENTITY_PATH = '/__board/info'
const ASK_TIMEOUT_MS = 1_000
const START_TIMEOUT_MS = 10_000
const STOP_TIMEOUT_MS = 5_000
const POLL_EVERY_MS = 100
const SERVER_PATH = fileURLToPath(new URL('../server/main.ts', import.meta.url))

/** @typedef {{ kind: 'free' } | { kind: 'other-program' } | { kind: 'board', version: string, processId: number }} PortHolder */

/** @param {number} port */
export const boardAddress = port => `http://${BOARD_HOST}:${port}`

/**
 * @param {unknown} answer
 * @returns {answer is { version: string, processId: number }}
 */
function isBoardIdentity(answer) {
  if (typeof answer !== 'object' || answer === null) return false

  const { version, processId } = /** @type {Record<string, unknown>} */ (answer)
  return typeof version === 'string' && Number.isInteger(processId) && /** @type {number} */ (processId) > 0
}

/** @param {unknown} error */
const isConnectionRefused = error => error instanceof Error && /** @type {NodeJS.ErrnoException | undefined} */ (error.cause)?.code === 'ECONNREFUSED'

/**
 * @param {number} port
 * @returns {Promise<PortHolder>}
 */
export async function askPortHolder(port) {
  try {
    const response = await fetch(`${boardAddress(port)}${BOARD_IDENTITY_PATH}`, { signal: AbortSignal.timeout(ASK_TIMEOUT_MS) })
    // A reply that is not JSON comes from some other program, which the kind below records.
    const answer = await response.json().catch(() => undefined)

    return isBoardIdentity(answer) ? { kind: 'board', version: answer.version, processId: answer.processId } : { kind: 'other-program' }
  } catch (error) {
    return isConnectionRefused(error) ? { kind: 'free' } : { kind: 'other-program' }
  }
}

/**
 * @param {() => Promise<boolean>} isDone
 * @param {number} timeoutMs
 * @param {string} timeoutMessage
 */
async function waitUntil(isDone, timeoutMs, timeoutMessage) {
  const deadlineMs = Date.now() + timeoutMs

  while (Date.now() < deadlineMs) {
    if (await isDone()) return
    await sleep(POLL_EVERY_MS)
  }

  throw new Error(timeoutMessage)
}

/**
 * @param {number} processId
 * @param {number} port
 */
async function stopBoard(processId, port) {
  try {
    process.kill(processId)
  } catch (error) {
    // Another launcher stopped the same old board first.
    if (/** @type {NodeJS.ErrnoException} */ (error).code !== 'ESRCH') throw error
  }

  const isGone = async () => {
    const holder = await askPortHolder(port)
    return holder.kind !== 'board' || holder.processId !== processId
  }
  await waitUntil(isGone, STOP_TIMEOUT_MS, `The old board, process ${processId}, still holds port ${port}`)
}

/**
 * @param {number} port
 * @returns {number | undefined} the process id of the started server
 */
function spawnServer(port) {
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
 * @param {{ port: number }} options
 * @returns {Promise<{ address: string, startedProcessId?: number }>}
 */
export async function ensureBoard({ port }) {
  if (!process.features.typescript) throw new Error(`The session board needs Node 22.18 or newer, which runs TypeScript files. This is Node ${process.version}.`)

  const version = readPluginVersion()
  const holder = await askPortHolder(port)
  if (holder.kind === 'other-program') throw new Error(`Another program answers on port ${port}. Set BOARD_PORT to a free port.`)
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
