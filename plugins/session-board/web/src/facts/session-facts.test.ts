import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import { type BoardSession, type ProgressStep, STALE_AFTER_MS } from '../../../shared/board-session.ts'
import { alertKindOf, contextSavingsLine, isListedUnder, isResting, longestRestFirst, needsYou, openMsOf, openRequestOf, waitsOnAnswerFirst } from './session-facts.ts'

const blockedStep: ProgressStep = { title: 'Wait for review', state: 'blocked' }
const activeStep: ProgressStep = { title: 'Build it', state: 'active' }

function session(sessionId: string, group: BoardSession['group'], steps: ProgressStep[]): BoardSession {
  return { sessionId, sessionName: sessionId, isBusy: false, steps, agents: [], heartbeatAtMs: 0, group }
}

describe('needsYou', () => {
  test('a done session counts only while it asks for something', () => {
    assert.equal(needsYou(session('a', 'done', [])), false)
    assert.equal(needsYou({ ...session('a', 'done', []), needsYou: { ask: 'merge it', sinceMs: 0 } }), true)
  })

  test('a stale session counts', () => {
    assert.equal(needsYou(session('a', 'stale', [activeStep])), true)
  })

  test('a session with a blocked step counts', () => {
    assert.equal(needsYou(session('a', 'working', [activeStep, blockedStep])), true)
    assert.equal(needsYou(session('a', 'idle', [blockedStep])), true)
  })

  test('a session with no blocked step that is not stale does not count', () => {
    assert.equal(needsYou(session('a', 'working', [activeStep])), false)
  })
})

describe('isResting', () => {
  test('an idle session rests, with or without a task', () => {
    assert.equal(isResting(session('a', 'idle', [])), true)
  })

  test('a blocked or a working session does not rest', () => {
    assert.equal(isResting(session('a', 'idle', [blockedStep])), false)
    assert.equal(isResting(session('a', 'working', [activeStep])), false)
  })
})

test('the idle filter leaves out a blocked session, and the all filter keeps it', () => {
  const blockedSession = session('a', 'idle', [blockedStep])

  assert.equal(isListedUnder('idle', blockedSession), false)
  assert.equal(isListedUnder('all', blockedSession), true)
})

test('longestRestFirst puts the longest rest on top and an unknown one last', () => {
  const unknown = session('unknown', 'idle', [])
  const short = { ...session('short', 'idle', []), lastTurn: { endedAtMs: 9_000, isAnswered: true } }
  const long = { ...session('long', 'idle', []), lastTurn: { endedAtMs: 1_000, isAnswered: false } }

  assert.deepEqual(longestRestFirst([unknown, short, long]).map(({ sessionId }) => sessionId), ['long', 'short', 'unknown'])
})

describe('alertKindOf', () => {
  test('an open prompt wins over a blocked step and counts even when every step is done', () => {
    const waitingOn = { kind: 'permission', sinceMs: 0 } as const

    assert.equal(alertKindOf({ ...session('a', 'working', [blockedStep]), waitingOn }), 'permission')
    assert.equal(needsYou({ ...session('a', 'done', []), waitingOn }), true)
  })
})

test('openRequestOf names the reported request before the blocked step', () => {
  const blockedSession = { ...session('a', 'idle', [blockedStep]), blockedSinceMs: 5 }
  const reported = { ask: 'pick a mockup', sinceMs: 9 }

  assert.deepEqual(openRequestOf(blockedSession), { ask: 'Wait for review', sinceMs: 5 })
  assert.deepEqual(openRequestOf({ ...blockedSession, needsYou: reported }), reported)
})

describe('openMsOf', () => {
  const startedSession = { ...session('a', 'working', []), startedAtMs: 1_000, heartbeatAtMs: 50_000 }

  test('a session in touch counts up to now', () => {
    assert.equal(openMsOf(startedSession, 51_000), 50_000)
  })

  test('a quiet session stops counting at its last heartbeat', () => {
    assert.equal(openMsOf(startedSession, 50_001 + STALE_AFTER_MS), 49_000)
  })

  test('a session that never reported its start has no open time', () => {
    assert.equal(openMsOf(session('a', 'working', []), 51_000), undefined)
  })
})

describe('waitsOnAnswerFirst', () => {
  test('the longest wait on an answer comes first', () => {
    const justBlocked = { ...session('just-blocked', 'idle', [blockedStep]), blockedSinceMs: 9_000 }
    const longPrompt = { ...session('long-prompt', 'working', []), waitingOn: { kind: 'permission', sinceMs: 1_000 } } as const

    assert.deepEqual(waitsOnAnswerFirst([justBlocked, longPrompt]).map(({ sessionId }) => sessionId), ['long-prompt', 'just-blocked'])
  })

  test('sessions that wait on an answer come first and the others keep their order', () => {
    const sessions = [session('quiet', 'stale', [activeStep]), session('calm', 'idle', []), session('stuck', 'idle', [blockedStep]), session('also-calm', 'idle', [])]

    assert.deepEqual(waitsOnAnswerFirst(sessions).map(({ sessionId }) => sessionId), ['stuck', 'quiet', 'calm', 'also-calm'])
  })
})

describe('contextSavingsLine', () => {
  test('names the compact characters, caps and read backs', () => {
    assert.equal(contextSavingsLine({ caps: 3, charactersKeptOut: 61_200, readBacks: 1 }), 'Context guard kept 61k characters out in 3 caps, 1 read back')
  })

  test('uses singular for one cap and plural for no read backs', () => {
    assert.equal(contextSavingsLine({ caps: 1, charactersKeptOut: 950, readBacks: 0 }), 'Context guard kept 950 characters out in 1 cap, 0 read backs')
  })

  test('keeps one decimal below ten thousand and in millions', () => {
    assert.equal(contextSavingsLine({ caps: 2, charactersKeptOut: 4_200, readBacks: 0 }), 'Context guard kept 4.2k characters out in 2 caps, 0 read backs')
    assert.equal(contextSavingsLine({ caps: 9, charactersKeptOut: 1_500_000, readBacks: 2 }), 'Context guard kept 1.5M characters out in 9 caps, 2 read backs')
  })
})
