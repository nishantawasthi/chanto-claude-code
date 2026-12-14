import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import type { BoardSession, ProgressStep } from '../../../shared/board-session.ts'
import { blockedFirst, needsYou } from './session-facts.ts'

const blockedStep: ProgressStep = { title: 'Wait for review', state: 'blocked' }
const activeStep: ProgressStep = { title: 'Build it', state: 'active' }

function session(sessionId: string, group: BoardSession['group'], steps: ProgressStep[]): BoardSession {
  return { sessionId, sessionName: sessionId, isBusy: false, steps, agents: [], heartbeatAtMs: 0, group }
}

describe('needsYou', () => {
  test('a done session with a blocked step never counts', () => {
    assert.equal(needsYou(session('a', 'done', [blockedStep])), false)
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

describe('blockedFirst', () => {
  test('blocked sessions come first and the others keep their order', () => {
    const sessions = [session('quiet', 'stale', [activeStep]), session('calm', 'idle', []), session('stuck', 'idle', [blockedStep]), session('also-calm', 'idle', [])]

    assert.deepEqual(blockedFirst(sessions).map(({ sessionId }) => sessionId), ['stuck', 'quiet', 'calm', 'also-calm'])
  })
})
