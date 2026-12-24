import type { AgentOutcome, BoardSession, FinishedAgent } from '../../../shared/board-session.ts'

const MINUTE_MS = 60_000
// session-progress drops a finished agent from its file after the same time, so a longer one here shows nothing more.
export const FINISHED_AGENT_SHOWN_MS = 15 * MINUTE_MS

export const OUTCOME_ICONS: Record<AgentOutcome, string> = { completed: 's-done', failed: 's-failed', stopped: 's-stopped' }

export const OUTCOME_WORDS: Record<AgentOutcome, string> = { completed: 'done', failed: 'failed', stopped: 'stopped' }

const OUTCOMES_WORST_FIRST: AgentOutcome[] = ['failed', 'stopped', 'completed']

const compareOutcomes = (a: AgentOutcome, b: AgentOutcome) => OUTCOMES_WORST_FIRST.indexOf(a) - OUTCOMES_WORST_FIRST.indexOf(b)

const compareFinishedAgents = (a: FinishedAgent, b: FinishedAgent) => compareOutcomes(a.outcome, b.outcome) || b.finishedAtMs - a.finishedAtMs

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

/** Of the marks closer than the smallest distance, only the one with the worst outcome is kept. */
export function endMarksApart<Mark extends { outcome: AgentOutcome; positionPx: number }>(marks: Mark[], smallestDistancePx: number): Mark[] {
  const keptMarks: Mark[] = []

  for (const mark of marks.toSorted((a, b) => compareOutcomes(a.outcome, b.outcome))) {
    const isClear = keptMarks.every(({ positionPx }) => Math.abs(positionPx - mark.positionPx) >= smallestDistancePx)
    if (isClear) keptMarks.push(mark)
  }

  return keptMarks
}

export function countOutcomes(finishedAgents: FinishedAgent[]): { outcome: AgentOutcome; count: number }[] {
  const outcomeCounts = OUTCOMES_WORST_FIRST.map(outcome => ({ outcome, count: finishedAgents.filter(agent => agent.outcome === outcome).length }))
  return outcomeCounts.filter(({ count }) => count > 0)
}
