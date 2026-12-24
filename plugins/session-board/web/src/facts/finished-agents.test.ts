import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import type { BoardSession, FinishedAgent } from '../../../shared/board-session.ts'
import { countOutcomes, endMarksApart, FINISHED_AGENT_SHOWN_MS, finishedLanesOf, recentlyFinishedAgents } from './finished-agents.ts'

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

describe('endMarksApart', () => {
  const mark = (outcome: FinishedAgent['outcome'], positionPx: number) => ({ outcome, positionPx })
  const MARK_CASES = [
    { rule: 'marks a full width apart are all kept', marks: [mark('completed', 0), mark('completed', 16)], keptPositions: [0, 16] },
    { rule: 'of two that overlap the worse outcome stays', marks: [mark('completed', 10), mark('stopped', 14)], keptPositions: [14] },
    { rule: 'failed wins over stopped and completed', marks: [mark('stopped', 0), mark('completed', 5), mark('failed', 10)], keptPositions: [10] },
    { rule: 'within one outcome the mark given first stays', marks: [mark('completed', 20), mark('completed', 12)], keptPositions: [20] },
    { rule: 'a mark clear of the kept one stays, though it touches a dropped one', marks: [mark('failed', 0), mark('stopped', 12), mark('completed', 24)], keptPositions: [0, 24] },
  ]

  for (const { rule, marks, keptPositions } of MARK_CASES) {
    test(rule, () => {
      assert.deepEqual(endMarksApart(marks, 16).map(({ positionPx }) => positionPx), keptPositions)
    })
  }
})

test('countOutcomes leaves out an outcome no agent had', () => {
  const agents = [finishedAgent('a', 'completed'), finishedAgent('b', 'failed'), finishedAgent('c', 'completed')]

  assert.deepEqual(countOutcomes(agents), [{ outcome: 'failed', count: 1 }, { outcome: 'completed', count: 2 }])
})
