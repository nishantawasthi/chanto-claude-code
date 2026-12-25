import assert from 'node:assert/strict'
import { test } from 'node:test'

import type { BoardSession } from '../../../shared/board-session.ts'
import { statusOf } from './session-status.ts'

const restingSession: BoardSession = { sessionId: 'a', sessionName: 'a', isBusy: false, steps: [], agents: [], heartbeatAtMs: 0, group: 'idle' }

const PERMISSION_WAIT: BoardSession['waitingOn'] = { kind: 'permission', sinceMs: 0 }

const STATUS_CASES: { rule: string; facts: Partial<BoardSession>; title: string }[] = [
  { rule: 'an answered last turn is idle', facts: { lastTurn: { endedAtMs: 0, isAnswered: true } }, title: 'Idle' },
  { rule: 'a last turn without an answer is stopped', facts: { lastTurn: { endedAtMs: 0, isAnswered: false } }, title: 'Stopped' },
  { rule: 'an idle session with no last turn is idle', facts: {}, title: 'Idle' },
  { rule: 'a blocked session needs you, however its last turn ended', facts: { steps: [{ title: 'Pick a plan', state: 'blocked' }], lastTurn: { endedAtMs: 0, isAnswered: false } }, title: 'Needs you' },
  { rule: 'a session that works again is working', facts: { group: 'working', lastTurn: { endedAtMs: 0, isAnswered: true } }, title: 'Working' },
  { rule: 'a working session that asks for permission needs you', facts: { group: 'working', waitingOn: PERMISSION_WAIT }, title: 'Needs you' },
  { rule: 'a working session that asks a question needs you', facts: { group: 'working', waitingOn: { kind: 'question', sinceMs: 0 } }, title: 'Needs you' },
  { rule: 'a working session with a blocked step needs you', facts: { group: 'working', steps: [{ title: 'Pick a plan', state: 'blocked' }] }, title: 'Needs you' },
  { rule: 'an idle session that reported a request needs you', facts: { needsYou: { ask: 'pick a mockup', sinceMs: 0 } }, title: 'Needs you' },
  { rule: 'a done session that still waits on you needs you', facts: { group: 'done', waitingOn: PERMISSION_WAIT }, title: 'Needs you' },
  { rule: 'a session that went quiet needs you', facts: { group: 'stale' }, title: 'Needs you' },
  { rule: 'a done session with nothing to answer is done', facts: { group: 'done' }, title: 'Done' },
]

for (const { rule, facts, title } of STATUS_CASES) {
  test(rule, () => {
    assert.equal(statusOf({ ...restingSession, ...facts }).title, title)
  })
}
