import { openRequestOf } from '../progress/progress-model'
import type { NeedsYouSession, OpenNeed, SessionEntry } from '../types'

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

  return shownEntries
    .map(entry => needOf(entry, nowMs))
    .filter(need => need !== undefined)
    .toSorted(quietLastThenLongestWait)
}

/** What a session that is still heard from waits on its user for. */
export function openNeedOf(entry: SessionEntry): OpenNeed | undefined {
  const request = openRequestOf(entry)

  return entry.waitingOn ?? (request && { kind: 'request', ...request })
}

function needOf(entry: SessionEntry, nowMs: number): NeedsYouSession | undefined {
  const { sessionName, heartbeatAtMs } = entry
  if (groupOf(entry, nowMs) === 'stale') return { sessionName, kind: 'quiet', sinceMs: heartbeatAtMs }

  const isHeardFrom = nowMs - heartbeatAtMs <= STALE_AFTER_MS
  const need = isHeardFrom ? openNeedOf(entry) : undefined

  return need && { sessionName, ...need }
}

function quietLastThenLongestWait(a: NeedsYouSession, b: NeedsYouSession): number {
  const quietOrder = Number(a.kind === 'quiet') - Number(b.kind === 'quiet')

  return quietOrder || (a.sinceMs ?? 0) - (b.sinceMs ?? 0)
}
