import { expect, test } from 'claude-code/testing'

import { isWaitingShell, restartCommand } from './restart-command'

const PARENTS = [
  { commandLine: '-zsh', isWaiting: true },
  { commandLine: '/bin/bash --login', isWaiting: true },
  { commandLine: '/opt/homebrew/bin/fish -il', isWaiting: true },
  { commandLine: 'zsh -ic claude --continue || claude', isWaiting: false },
  { commandLine: 'bash start-claude.sh', isWaiting: false },
  { commandLine: 'node launcher.js', isWaiting: false },
  { commandLine: '', isWaiting: false },
]

for (const { commandLine, isWaiting } of PARENTS) {
  test(`"${commandLine}" ${isWaiting ? 'stays open' : 'does not stay open'} after Claude exits`, () => {
    expect(isWaitingShell(commandLine)).toBe(isWaiting)
  })
}

test('a folder with spaces and quotes reaches the shell as one path', () => {
  expect(restartCommand({ folder: "/work/dan's orders", handoffKey: 'key-1' })).toBe(
    String.raw`cd '/work/dan'\''s orders' && AGENT_READY_DOCS_HANDOFF_KEY=key-1 claude`,
  )
})
