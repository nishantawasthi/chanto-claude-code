import { execFileSync } from 'node:child_process'

import { hasExitedWithin } from './process-exit.ts'

const EXIT_TIMEOUT_MS = 60_000
const ENTER = '\r'

const [claudeProcessId, rexBlock, startCommand] = process.argv.slice(2)
if (!claudeProcessId || !rexBlock || !startCommand) throw new Error('Usage: type-after-exit.ts <process id> <rex block> <command>')

if (await hasExitedWithin(Number(claudeProcessId), EXIT_TIMEOUT_MS)) {
  execFileSync('rex', ['send', '--block', rexBlock, '--', startCommand + ENTER])
}
