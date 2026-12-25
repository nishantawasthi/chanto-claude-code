import { spawn } from 'node:child_process'
import { mkdirSync, openSync } from 'node:fs'
import { join } from 'node:path'

const TYPE_AFTER_EXIT = join(import.meta.dirname, 'type-after-exit.ts')

const [logFolder, ...waiterArguments] = process.argv.slice(2)
if (!logFolder) throw new Error('Usage: launch.ts <log folder> <process id> <rex block> <command>')

mkdirSync(logFolder, { recursive: true })
const errorLog = openSync(join(logFolder, 'restart-errors.log'), 'a')

const waiter = spawn(process.execPath, [TYPE_AFTER_EXIT, ...waiterArguments], {
  detached: true,
  stdio: ['ignore', 'ignore', errorLog],
  windowsHide: true,
})
waiter.unref()

console.log(waiter.pid)
