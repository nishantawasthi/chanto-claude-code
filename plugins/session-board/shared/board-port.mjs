export const BOARD_HOST = '127.0.0.1'

const DEFAULT_BOARD_PORT = 4790
const LOWEST_PORT = 1
const HIGHEST_PORT = 65_535

/**
 * The port from BOARD_PORT, or 4790 when it is unset or empty.
 * @param {NodeJS.ProcessEnv} env
 * @returns {number}
 */
export function boardPortFrom(env) {
  const portText = env.BOARD_PORT
  if (!portText) return DEFAULT_BOARD_PORT

  const port = Number(portText)
  const isPort = Number.isInteger(port) && port >= LOWEST_PORT && port <= HIGHEST_PORT
  if (!isPort) throw new Error(`BOARD_PORT must be a whole number from ${LOWEST_PORT} to ${HIGHEST_PORT}, not "${portText}"`)

  return port
}
