import { boardPortFrom } from '../shared/board-port.mjs'
import { ensureBoard } from '../launcher/board-server.mjs'

try {
  const { address } = await ensureBoard({ port: boardPortFrom(process.env) })
  console.log(`Session board: ${address}`)
} catch (error) {
  console.error(`The session board did not start: ${/** @type {Error} */ (error).message}`)
  process.exitCode = 1
}
