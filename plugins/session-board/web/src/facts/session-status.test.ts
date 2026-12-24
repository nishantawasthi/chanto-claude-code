import assert from 'node:assert/strict'
import { test } from 'node:test'

import type { BoardSession } from '../../../shared/board-session.ts'
import { statusOf } from './session-status.ts'

const restingSession: BoardSession = { sessionId: 'a', sessionName: 'a', isBusy: false, steps: [], agents: [], heartbeatAtMs: 0, group: 'idle' }

const STATUS_CASES: { rule: string; facts: Partial<BoardSession>; title: string }[] = [
  { rule: 'an answered last turn is your turn', facts: { lastTurn: { endedAtMs: 0, isAnswered: true } }, title: 'Your turn' },
  { rule: 'a last turn without an answer is stopped', facts: { lastTurn: { endedAtMs: 0, isAnswered: false } }, title: 'Stopped' },
  { rule: 'an idle session with no last turn is your turn', facts: {}, title: 'Your turn' },
  { rule: 'a blocked session needs you, however its last turn ended', facts: { steps: [{ title: 'Pick a plan', state: 'blocked' }], lastTurn: { endedAtMs: 0, isAnswered: false } }, title: 'Needs you' },
  { rule: 'a session that works again is working', facts: { group: 'working', lastTurn: { endedAtMs: 0, isAnswered: true } }, title: 'Working' },
]

for (const { rule, facts, title } of STATUS_CASES) {
  test(rule, () => {
    assert.equal(statusOf({ ...restingSession, ...facts }).title, title)
  })
}
