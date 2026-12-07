const MINUTE_MS = 60_000
const QUARTER_MS = 15 * MINUTE_MS
export const TIMELINE_SPAN_MS = 60 * MINUTE_MS

/** Live, the timeline ends at the next quarter hour so "now" walks right. Frozen, it ends at the frozen now, never after it. */
export function timelineEndMs(nowMs: number, isFrozen: boolean): number {
  return isFrozen ? nowMs : Math.ceil(nowMs / QUARTER_MS) * QUARTER_MS
}

/** Where a moment sits on the timeline, from 0 at its start to 1 at its end, clamped. */
export function timelineShare(atMs: number, endMs: number): number {
  const share = (atMs - (endMs - TIMELINE_SPAN_MS)) / TIMELINE_SPAN_MS
  return Math.min(Math.max(share, 0), 1)
}

/** The quarter hours shown on the axis, oldest first. */
export function quarterHoursOn(endMs: number): number[] {
  const lastQuarterMs = Math.floor(endMs / QUARTER_MS) * QUARTER_MS
  const quarterCount = Math.floor((lastQuarterMs - (endMs - TIMELINE_SPAN_MS)) / QUARTER_MS) + 1

  return Array.from({ length: quarterCount }, (_, index) => lastQuarterMs - (quarterCount - 1 - index) * QUARTER_MS)
}

/** The quarter hours that get a label: the ones after "now" keep their gridline but say nothing. */
export const labelledQuarterHoursOn = (endMs: number, nowMs: number): number[] => quarterHoursOn(endMs).filter(quarterMs => quarterMs <= nowMs)

/** A moment that falls before the timeline starts is drawn clamped at its left edge. */
export const startsBeforeTimeline = (atMs: number, endMs: number): boolean => atMs < endMs - TIMELINE_SPAN_MS

/** How far the last quarter-hour gridline sits from the right edge, as a share of the timeline. */
export function lastGridlineOffset(endMs: number): number {
  return (endMs % QUARTER_MS) / TIMELINE_SPAN_MS
}

export function isHalfHour(atMs: number): boolean {
  return new Date(atMs).getMinutes() % 30 === 0
}
