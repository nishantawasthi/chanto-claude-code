import { expect, test } from 'claude-code/testing'

import { groupOf, sessionsNeedingYou } from './needs-you'
import type { ProgressStep, SessionEntry } from '../progress/progress-model'

const NOW_MS = 1_800_000_000_000
const MINUTE_MS = 60_000
const OWN_SESSION_ID = 'session-own'

const BLOCKED_STEPS: ProgressStep[] = [
  { title: 'Plan', state: 'done' },
  { title: 'Your call on rounding', state: 'blocked' },
]
const DONE_STEPS: ProgressStep[] = [{ title: 'Plan', state: 'done' }]

function sessionEntry(sessionId: string, overrides: Partial<SessionEntry> = {}): SessionEntry {
  return {
    sessionId,
    sessionName: sessionId,
    isBusy: false,
    task: 'Task',
    steps: [{ title: 'Plan', state: 'active' }],
    agents: [],
    heartbeatAtMs: NOW_MS,
    ...overrides,
  }
}

test('groups follow the shared rules, done before stale before working', () => {
  const agent = { id: 'agent-1', agentType: 'coder', description: 'Build', startedAtMs: NOW_MS }

  expect(groupOf(sessionEntry('a', { steps: DONE_STEPS, heartbeatAtMs: NOW_MS - 5 * MINUTE_MS }), NOW_MS)).toBe('done')
  expect(groupOf(sessionEntry('a', { isBusy: true, heartbeatAtMs: NOW_MS - 3 * MINUTE_MS }), NOW_MS)).toBe('stale')
  expect(groupOf(sessionEntry('a', { isBusy: true }), NOW_MS)).toBe('working')
  expect(groupOf(sessionEntry('a', { agents: [agent] }), NOW_MS)).toBe('working')
  expect(groupOf(sessionEntry('a'), NOW_MS)).toBe('idle')
  expect(groupOf(sessionEntry('a', { task: undefined, steps: [] }), NOW_MS)).toBe('idle')
})

test('a reported request needs him, and so does a blocked step', () => {
  const entries = [
    sessionEntry('asking', { needsYou: { ask: 'pick a mockup', sinceMs: NOW_MS - 2 * MINUTE_MS } }),
    sessionEntry('done-and-asking', { steps: DONE_STEPS, needsYou: { ask: 'merge it', sinceMs: NOW_MS - 90_000 } }),
    sessionEntry('blocked', { steps: BLOCKED_STEPS, blockedSinceMs: NOW_MS - MINUTE_MS }),
    sessionEntry('fine'),
  ]

  expect(sessionsNeedingYou(entries, OWN_SESSION_ID, NOW_MS)).toEqual([
    { sessionName: 'asking', kind: 'request', ask: 'pick a mockup', sinceMs: NOW_MS - 2 * MINUTE_MS },
    { sessionName: 'done-and-asking', kind: 'request', ask: 'merge it', sinceMs: NOW_MS - 90_000 },
    { sessionName: 'blocked', kind: 'request', ask: 'Your call on rounding', sinceMs: NOW_MS - MINUTE_MS },
  ])
})

test('a prompt that waits on him wins over a blocked step and a done task, until the session goes quiet', () => {
  const waitingOn = { kind: 'permission', sinceMs: NOW_MS - 4 * MINUTE_MS } as const
  const entries = [
    sessionEntry('blocked-too', { steps: BLOCKED_STEPS, waitingOn }),
    sessionEntry('done-too', { steps: DONE_STEPS, waitingOn }),
    sessionEntry('quiet', { waitingOn, heartbeatAtMs: NOW_MS - 3 * MINUTE_MS }),
  ]

  expect(sessionsNeedingYou(entries, OWN_SESSION_ID, NOW_MS)).toEqual([
    { sessionName: 'blocked-too', ...waitingOn },
    { sessionName: 'done-too', ...waitingOn },
    { sessionName: 'quiet', kind: 'quiet', sinceMs: NOW_MS - 3 * MINUTE_MS },
  ])
})

test('the longest wait comes first and quiet sessions come last', () => {
  const waitingSince = (sinceMs: number) => ({ waitingOn: { kind: 'question', sinceMs } as const })
  const entries = [
    sessionEntry('quiet', { heartbeatAtMs: NOW_MS - 9 * MINUTE_MS }),
    sessionEntry('short-wait', waitingSince(NOW_MS - MINUTE_MS)),
    sessionEntry('long-wait', waitingSince(NOW_MS - 5 * MINUTE_MS)),
  ]

  expect(sessionsNeedingYou(entries, OWN_SESSION_ID, NOW_MS).map(session => session.sessionName)).toEqual(['long-wait', 'short-wait', 'quiet'])
})

test('a session quiet for over 2 minutes needs him, and quiet wins over blocked', () => {
  const entries = [
    sessionEntry('quiet', { heartbeatAtMs: NOW_MS - 2 * MINUTE_MS - 1 }),
    sessionEntry('quiet-and-blocked', { steps: BLOCKED_STEPS, heartbeatAtMs: NOW_MS - 3 * MINUTE_MS }),
    sessionEntry('just-heard', { heartbeatAtMs: NOW_MS - 2 * MINUTE_MS }),
  ]

  expect(sessionsNeedingYou(entries, OWN_SESSION_ID, NOW_MS)).toEqual([
    { sessionName: 'quiet-and-blocked', kind: 'quiet', sinceMs: NOW_MS - 3 * MINUTE_MS },
    { sessionName: 'quiet', kind: 'quiet', sinceMs: NOW_MS - 2 * MINUTE_MS - 1 },
  ])
})

test('a done session gone quiet needs nothing, whatever it asked for', () => {
  const goneQuiet = { steps: DONE_STEPS, heartbeatAtMs: NOW_MS - 5 * MINUTE_MS }
  const entries = [sessionEntry('done', goneQuiet), sessionEntry('done-and-asking', { ...goneQuiet, needsYou: { ask: 'merge it', sinceMs: NOW_MS - 6 * MINUTE_MS } })]

  expect(sessionsNeedingYou(entries, OWN_SESSION_ID, NOW_MS)).toEqual([])
})

test('his own session is left out', () => {
  const entries = [sessionEntry(OWN_SESSION_ID, { steps: BLOCKED_STEPS, heartbeatAtMs: NOW_MS - 5 * MINUTE_MS })]

  expect(sessionsNeedingYou(entries, OWN_SESSION_ID, NOW_MS)).toEqual([])
})

test('a session hidden after 10 minutes without a heartbeat is left out', () => {
  const entries = [sessionEntry('hidden', { heartbeatAtMs: NOW_MS - 10 * MINUTE_MS - 1 })]

  expect(sessionsNeedingYou(entries, OWN_SESSION_ID, NOW_MS)).toEqual([])
})
