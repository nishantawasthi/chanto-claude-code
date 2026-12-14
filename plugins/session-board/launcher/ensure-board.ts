import { boardPortFrom } from '../shared/board-port.ts'
import { errorMessageOf } from '../shared/error-details.ts'
import { ensureBoard } from './board-server.ts'

try {
  const { address } = await ensureBoard({ port: boardPortFrom(process.env) })
  console.log(`Session board: ${address}`)
} catch (error) {
  console.error(`The session board did not start: ${errorMessageOf(error)}`)
  process.exitCode = 1
}
