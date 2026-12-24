export const BOARD_HOST = '127.0.0.1'
export const BOARD_IDENTITY_PATH = '/__board/info'

const DEFAULT_BOARD_PORT = 4790
const LOWEST_PORT = 1
const HIGHEST_PORT = 65_535

/** The port from BOARD_PORT, or 4790 when it is unset or empty. */
export function boardPortFrom(env: NodeJS.ProcessEnv): number {
  const portText = env.BOARD_PORT
  if (!portText) return DEFAULT_BOARD_PORT

  const port = Number(portText)
  const isPort = Number.isInteger(port) && port >= LOWEST_PORT && port <= HIGHEST_PORT
  if (!isPort) throw new Error(`BOARD_PORT must be a whole number from ${LOWEST_PORT} to ${HIGHEST_PORT}, not "${portText}"`)

  return port
}
