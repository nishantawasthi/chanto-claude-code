import { boardPortFrom } from '../shared/board-port.ts'
import { errorMessageOf } from '../shared/error-details.ts'
import { stopRunningBoard } from './board-server.ts'

try {
  const { wasRunning } = await stopRunningBoard({ port: boardPortFrom(process.env) })
  console.log(wasRunning ? 'Session board stopped.' : 'The session board was not running.')
} catch (error) {
  console.error(`The session board did not stop: ${errorMessageOf(error)}`)
  process.exitCode = 1
}
