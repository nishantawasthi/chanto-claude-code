import assert from 'node:assert/strict'
import { test } from 'node:test'

import { labelledQuarterHoursOn, lastGridlineOffset, quarterHoursOn, startsBeforeTimeline, timelineEndMs, timelineShare } from './timeline.ts'

const MINUTE_MS = 60_000
const at = (hours: number, minutes: number) => Date.UTC(2026, 11, 7, hours, minutes)

test('live, the timeline ends at the next quarter hour', () => {
  assert.equal(timelineEndMs(at(16, 7), false), at(16, 15))
})

test('frozen, the timeline ends at the frozen now, so no quarter after it shows', () => {
  const endMs = timelineEndMs(at(16, 7), true)

  assert.equal(endMs, at(16, 7))
  assert.equal(timelineShare(at(16, 7), endMs), 1)
  assert.deepEqual(quarterHoursOn(endMs), [at(15, 15), at(15, 30), at(15, 45), at(16, 0)])
  assert.ok(Math.abs(lastGridlineOffset(endMs) - 7 / 60) < 1e-9)
})

test('on a quarter hour the axis shows five marks and the gridline sits on the edge', () => {
  assert.deepEqual(quarterHoursOn(at(16, 15)), [at(15, 15), at(15, 30), at(15, 45), at(16, 0), at(16, 15)])
  assert.equal(lastGridlineOffset(at(16, 15)), 0)
})

test('a moment before the timeline starts sits at its left edge', () => {
  assert.equal(timelineShare(at(16, 15) - 90 * MINUTE_MS, at(16, 15)), 0)
})

test('no quarter hour after now gets a label, though its gridline stays', () => {
  const endMs = timelineEndMs(at(16, 7), false)

  assert.deepEqual(quarterHoursOn(endMs).at(-1), at(16, 15))
  assert.deepEqual(labelledQuarterHoursOn(endMs, at(16, 7)), [at(15, 15), at(15, 30), at(15, 45), at(16, 0)])
})

test('a moment before the timeline starts is told apart from one on its edge', () => {
  assert.equal(startsBeforeTimeline(at(15, 14), at(16, 15)), true)
  assert.equal(startsBeforeTimeline(at(15, 15), at(16, 15)), false)
})
