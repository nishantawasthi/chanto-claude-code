import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import type { BoardSession, FinishedAgent } from '../../../shared/board-session.ts'
import { countOutcomes, FINISHED_AGENT_SHOWN_MS, finishedLanesOf, recentlyFinishedAgents } from './finished-agents.ts'

const NOW_MS = 100_000_000

function finishedAgent(id: string, outcome: FinishedAgent['outcome'], finishedAtMs = NOW_MS): FinishedAgent {
  return { id, agentType: 'coder', description: 'Build it', startedAtMs: 0, finishedAtMs, outcome }
}

function sessionWith(finishedAgents?: FinishedAgent[]): BoardSession {
  return { sessionId: 'a', sessionName: 'a', isBusy: true, steps: [], agents: [], finishedAgents, heartbeatAtMs: NOW_MS, group: 'working' }
}

const idsOf = (agents: FinishedAgent[]) => agents.map(({ id }) => id)

describe('recentlyFinishedAgents', () => {
  test('an agent leaves once it finished more than 15 minutes ago', () => {
    const lastMoment = finishedAgent('last-moment', 'completed', NOW_MS - FINISHED_AGENT_SHOWN_MS)
    const tooOld = finishedAgent('too-old', 'failed', NOW_MS - FINISHED_AGENT_SHOWN_MS - 1)

    assert.deepEqual(idsOf(recentlyFinishedAgents(sessionWith([tooOld, lastMoment]), NOW_MS)), ['last-moment'])
  })

  test('failed comes first, then stopped, then completed, the newest first within one outcome', () => {
    const agents = [finishedAgent('done', 'completed'), finishedAgent('old-stop', 'stopped', NOW_MS - 1), finishedAgent('new-stop', 'stopped'), finishedAgent('failed', 'failed', NOW_MS - 2)]

    assert.deepEqual(idsOf(recentlyFinishedAgents(sessionWith(agents), NOW_MS)), ['failed', 'new-stop', 'old-stop', 'done'])
  })

  test('a file from an older session-progress has none', () => {
    assert.deepEqual(recentlyFinishedAgents(sessionWith(undefined), NOW_MS), [])
  })
})

describe('finishedLanesOf', () => {
  const agents = ['a', 'b', 'c'].map(id => finishedAgent(id, 'completed'))
  const LANE_CASES = [
    { rule: 'agents that fit get a lane each', freeLaneCount: 3, ownLaneIds: ['a', 'b', 'c'], sharedLaneIds: [] },
    { rule: 'the last free lane is shared by those that do not fit', freeLaneCount: 2, ownLaneIds: ['a'], sharedLaneIds: ['b', 'c'] },
    { rule: 'one lane is left even when running agents take them all', freeLaneCount: -1, ownLaneIds: [], sharedLaneIds: ['a', 'b', 'c'] },
  ]

  for (const { rule, freeLaneCount, ownLaneIds, sharedLaneIds } of LANE_CASES) {
    test(rule, () => {
      const { ownLaneAgents, sharedLaneAgents } = finishedLanesOf(agents, freeLaneCount)

      assert.deepEqual(idsOf(ownLaneAgents), ownLaneIds)
      assert.deepEqual(idsOf(sharedLaneAgents), sharedLaneIds)
    })
  }
})

test('countOutcomes leaves out an outcome no agent had', () => {
  const agents = [finishedAgent('a', 'completed'), finishedAgent('b', 'failed'), finishedAgent('c', 'completed')]

  assert.deepEqual(countOutcomes(agents), [{ outcome: 'failed', count: 1 }, { outcome: 'completed', count: 2 }])
})
