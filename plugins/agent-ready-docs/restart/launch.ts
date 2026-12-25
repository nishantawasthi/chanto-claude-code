import { spawn } from 'node:child_process'
import { join } from 'node:path'

const TYPE_AFTER_EXIT = join(import.meta.dirname, 'type-after-exit.ts')

const waiter = spawn(process.execPath, [TYPE_AFTER_EXIT, ...process.argv.slice(2)], {
  detached: true,
  stdio: 'ignore',
  windowsHide: true,
})
waiter.unref()
