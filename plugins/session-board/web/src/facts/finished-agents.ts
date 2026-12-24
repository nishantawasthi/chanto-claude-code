import type { AgentOutcome, BoardSession, FinishedAgent } from '../../../shared/board-session.ts'

const MINUTE_MS = 60_000
export const FINISHED_AGENT_SHOWN_MS = 15 * MINUTE_MS

export const OUTCOME_ICONS: Record<AgentOutcome, string> = { completed: 's-done', failed: 's-failed', stopped: 's-stopped' }

export const OUTCOME_WORDS: Record<AgentOutcome, string> = { completed: 'done', failed: 'failed', stopped: 'stopped' }

const OUTCOMES_WORST_FIRST: AgentOutcome[] = ['failed', 'stopped', 'completed']

function compareFinishedAgents(a: FinishedAgent, b: FinishedAgent): number {
  const outcomeOrder = OUTCOMES_WORST_FIRST.indexOf(a.outcome) - OUTCOMES_WORST_FIRST.indexOf(b.outcome)
  return outcomeOrder || b.finishedAtMs - a.finishedAtMs
}

/** The worst outcome comes first, and within one outcome the agent that finished last. */
export function recentlyFinishedAgents(session: BoardSession, nowMs: number): FinishedAgent[] {
  const recentAgents = (session.finishedAgents ?? []).filter(({ finishedAtMs }) => nowMs - finishedAtMs <= FINISHED_AGENT_SHOWN_MS)
  return recentAgents.toSorted(compareFinishedAgents)
}

export type FinishedLanes = { ownLaneAgents: FinishedAgent[]; sharedLaneAgents: FinishedAgent[] }

/** Finished agents always get at least one lane. When they need more than are free, the last lane is shared by the rest. */
export function finishedLanesOf(finishedAgents: FinishedAgent[], freeLaneCount: number): FinishedLanes {
  const laneCount = Math.max(freeLaneCount, 1)
  const ownLaneCount = finishedAgents.length > laneCount ? laneCount - 1 : finishedAgents.length

  return { ownLaneAgents: finishedAgents.slice(0, ownLaneCount), sharedLaneAgents: finishedAgents.slice(ownLaneCount) }
}

export function countOutcomes(finishedAgents: FinishedAgent[]): { outcome: AgentOutcome; count: number }[] {
  const outcomeCounts = OUTCOMES_WORST_FIRST.map(outcome => ({ outcome, count: finishedAgents.filter(agent => agent.outcome === outcome).length }))
  return outcomeCounts.filter(({ count }) => count > 0)
}
