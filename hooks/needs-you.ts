import type { NeedsYouSession, SessionEntry } from '../types'

export type { NeedsYouSession }

export type SessionGroup = 'working' | 'idle' | 'done' | 'stale'

// Shared with the session-board server: the page and the band must agree on these times.
const STALE_AFTER_MS = 120_000
const HIDDEN_AFTER_MS = 600_000

export function groupOf(entry: SessionEntry, nowMs: number): SessionGroup {
  const isDone = entry.steps.length > 0 && entry.steps.every(step => step.state === 'done')
  if (isDone) return 'done'
  if (nowMs - entry.heartbeatAtMs > STALE_AFTER_MS) return 'stale'
  if (entry.isBusy || entry.agents.length > 0) return 'working'

  return 'idle'
}

export function sessionsNeedingYou(
  entries: SessionEntry[],
  ownSessionId: string | undefined,
  nowMs: number,
): NeedsYouSession[] {
  const shownEntries = entries.filter(
    entry => entry.sessionId !== ownSessionId && nowMs - entry.heartbeatAtMs <= HIDDEN_AFTER_MS,
  )

  return shownEntries.flatMap((entry): NeedsYouSession[] => {
    const group = groupOf(entry, nowMs)
    if (group === 'stale') return [{ sessionName: entry.sessionName, kind: 'quiet' }]

    const hasBlockedStep = group !== 'done' && entry.steps.some(step => step.state === 'blocked')

    return hasBlockedStep ? [{ sessionName: entry.sessionName, kind: 'blocked' }] : []
  })
}
