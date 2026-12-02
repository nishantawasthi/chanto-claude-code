import { expect, test } from 'claude-code/testing'

import {
  addRunningAgent,
  applyProgressUpdate,
  buildSessionRows,
  displayColumns,
  dropAbandonedAgents,
  entryFreshness,
  formatBand,
  formatElapsed,
  formatStepLines,
  parseProgressUpdate,
  removeRunningAgent,
  type ProgressStep,
  type SessionEntry,
} from './progress-model'

const NOW_MS = 1_800_000_000_000
const SECOND_MS = 1_000
const MINUTE_MS = 60 * SECOND_MS
const HOUR_MS = 60 * MINUTE_MS
const WORKING = { isWorking: true }
const NOT_WORKING = { isWorking: false }

const REVIEW_STEPS: ProgressStep[] = [
  { title: 'Research options', state: 'done' },
  { title: 'Plan approved', state: 'done' },
  { title: 'Code review', state: 'review' },
  { title: 'Push and link files', state: 'waiting' },
  { title: 'Key test', state: 'waiting' },
]

const ALL_DONE_STEPS: ProgressStep[] = REVIEW_STEPS.map(step => ({ ...step, state: 'done' }))

function sessionEntry(overrides: Partial<SessionEntry> = {}): SessionEntry {
  return {
    sessionId: 'session-1',
    sessionName: 'homepage',
    isBusy: false,
    steps: [],
    agents: [],
    heartbeatAtMs: NOW_MS,
    ...overrides,
  }
}

function reviewerAgent(startedAtMs: number) {
  return { id: 'agent-1', agentType: 'code-reviewer', description: 'Review the diff', startedAtMs }
}

test('elapsed time reads in seconds, minutes, then hours and minutes', () => {
  expect(formatElapsed(45 * SECOND_MS)).toBe('45s')
  expect(formatElapsed(12 * MINUTE_MS)).toBe('12m')
  expect(formatElapsed(65 * MINUTE_MS)).toBe('1h05m')
})

test('the band shows the task, the count, the current step and each running agent', () => {
  const entry = sessionEntry({
    task: 'Keyboard-first Mac',
    steps: REVIEW_STEPS,
    agents: [reviewerAgent(NOW_MS - 4 * MINUTE_MS)],
  })

  expect(formatBand(entry, NOW_MS, 200, NOT_WORKING)).toEqual({
    text: '◆ Keyboard-first Mac  2/5  🔍 Code review  ·  code-reviewer 4m',
    isIdle: false,
  })
})

test('the band shows the step as running while a turn runs', () => {
  const entry = sessionEntry({ task: 'Keyboard-first Mac', steps: REVIEW_STEPS })

  expect(formatBand(entry, NOW_MS, 200, WORKING)).toEqual({
    text: '◆ Keyboard-first Mac  2/5  🔍 Code review',
    isIdle: false,
  })
})

test('the band marks the step idle once the turn ends with no agent running', () => {
  const entry = sessionEntry({ task: 'Keyboard-first Mac', steps: REVIEW_STEPS })

  expect(formatBand(entry, NOW_MS, 200, NOT_WORKING)).toEqual({
    text: '◆ Keyboard-first Mac  2/5  🔍 Code review idle',
    isIdle: true,
  })
})

test('the band hides with no task open', () => {
  expect(formatBand(sessionEntry(), NOW_MS, 200, WORKING)).toBeUndefined()
})

test('the band shows the finished task for a minute, then hides', () => {
  const started = sessionEntry({ task: 'Keyboard-first Mac', steps: REVIEW_STEPS })
  const finished = applyProgressUpdate(
    started,
    { task: 'Keyboard-first Mac', steps: ALL_DONE_STEPS },
    NOW_MS,
  )

  const bandAfterHalfMinute = formatBand(finished, NOW_MS + 30 * SECOND_MS, 200, NOT_WORKING)
  expect(bandAfterHalfMinute?.text).toContain('✅')
  expect(bandAfterHalfMinute?.text).toContain('5/5')
  expect(bandAfterHalfMinute?.isIdle).toBe(false)
  expect(formatBand(finished, NOW_MS + 61 * SECOND_MS, 200, NOT_WORKING)).toBeUndefined()
})

test('a step reopened after finishing clears the finish time', () => {
  const finished = applyProgressUpdate(sessionEntry(), { task: 'Task', steps: ALL_DONE_STEPS }, NOW_MS)
  const reopened = applyProgressUpdate(finished, { task: 'Task', steps: REVIEW_STEPS }, NOW_MS)

  expect(finished.finishedAtMs).toBe(NOW_MS)
  expect(reopened.finishedAtMs).toBeUndefined()
})

test('a long band is cut to the width with an ellipsis', () => {
  const entry = sessionEntry({
    task: 'A very long task title that cannot fit in a narrow terminal',
    steps: REVIEW_STEPS,
    agents: [reviewerAgent(NOW_MS - 4 * MINUTE_MS)],
  })

  const band = formatBand(entry, NOW_MS, 30, WORKING)?.text ?? ''

  expect(displayColumns(band)).toBeLessThanOrEqual(30)
  expect(band.endsWith('…')).toBe(true)
})

test('freshness follows the heartbeat age', () => {
  const heartbeatAgo = (ageMs: number) => sessionEntry({ heartbeatAtMs: NOW_MS - ageMs })

  expect(entryFreshness(heartbeatAgo(1 * MINUTE_MS), NOW_MS)).toBe('fresh')
  expect(entryFreshness(heartbeatAgo(3 * MINUTE_MS), NOW_MS)).toBe('stale')
  expect(entryFreshness(heartbeatAgo(11 * MINUTE_MS), NOW_MS)).toBe('gone')
})

test('running agents are added, removed and dropped when abandoned', () => {
  const recentAgent = { ...reviewerAgent(NOW_MS - 1 * HOUR_MS), id: 'recent' }
  const abandonedAgent = { ...reviewerAgent(NOW_MS - 7 * HOUR_MS), id: 'abandoned' }
  const withBoth = addRunningAgent(addRunningAgent(sessionEntry(), recentAgent), abandonedAgent)

  expect(dropAbandonedAgents(withBoth, NOW_MS).agents.map(agent => agent.id)).toEqual(['recent'])
  expect(removeRunningAgent(withBoth, 'recent').agents.map(agent => agent.id)).toEqual(['abandoned'])
})

test('session rows keep duplicate names, drop gone sessions and mark stale ones', () => {
  const entries = [
    sessionEntry({ sessionId: 'a', sessionName: 'homepage', isBusy: true, task: 'Task', steps: REVIEW_STEPS }),
    sessionEntry({ sessionId: 'b', sessionName: 'homepage' }),
    sessionEntry({ sessionId: 'c', sessionName: 'crashed', heartbeatAtMs: NOW_MS - 11 * MINUTE_MS }),
    sessionEntry({ sessionId: 'd', sessionName: 'quiet', heartbeatAtMs: NOW_MS - 3 * MINUTE_MS }),
  ]

  const [header, ...rows] = buildSessionRows(entries, NOW_MS, 120)

  expect(header).toContain('Session')
  expect(rows.length).toBe(3)
  expect(rows.filter(row => row.startsWith('homepage')).length).toBe(2)
  expect(rows[0]).toContain('busy')
  expect(rows.some(row => row.includes('crashed'))).toBe(false)
  expect(rows.find(row => row.startsWith('quiet'))).toContain('stale')
})

test('a narrow pane drops the Now column and never exceeds the width', () => {
  const entries = [
    sessionEntry({
      sessionName: 'acme-lane-a-with-a-long-window-name',
      isBusy: true,
      task: 'Task',
      steps: REVIEW_STEPS,
      agents: [reviewerAgent(NOW_MS - 4 * MINUTE_MS)],
    }),
  ]

  const wideRows = buildSessionRows(entries, NOW_MS, 120)
  const narrowRows = buildSessionRows(entries, NOW_MS, 50)

  expect(wideRows[0]).toContain('Now')
  expect(narrowRows[0]).not.toContain('Now')
  for (const row of wideRows) expect(displayColumns(row)).toBeLessThanOrEqual(120)
  for (const row of narrowRows) expect(displayColumns(row)).toBeLessThanOrEqual(50)
})

test('East Asian wide characters count as two columns, half-width kana as one', () => {
  expect(displayColumns('日本語')).toBe(6)
  expect(displayColumns('カタカナ')).toBe(8)
  expect(displayColumns('ＡＢ')).toBe(4)
  expect(displayColumns('ｱ')).toBe(1)

  const japaneseBand = formatBand(sessionEntry({ task: '請求書の書き出しを出荷する', steps: REVIEW_STEPS }), NOW_MS, 20, WORKING)
  expect(displayColumns(japaneseBand?.text ?? '')).toBeLessThanOrEqual(20)
})

test('the steps pane lists the task, each step with its emoji, then each running agent', () => {
  const entry = sessionEntry({
    task: 'Keyboard-first Mac',
    steps: REVIEW_STEPS.slice(1, 3),
    agents: [reviewerAgent(NOW_MS - 4 * MINUTE_MS)],
  })

  expect(formatStepLines(entry, NOW_MS, 80)).toEqual([
    'Keyboard-first Mac',
    '  ✅ Plan approved',
    '  🔍 Code review',
    '  · code-reviewer: Review the diff (4m)',
  ])
  expect(formatStepLines(sessionEntry(), NOW_MS, 80)).toEqual(['No task reported yet.'])
  expect(formatStepLines(null, NOW_MS, 80)).toEqual(['No task reported yet.'])
})

test('a progress update needs a task and steps with known states', () => {
  const steps = [{ title: 'Plan approved', state: 'done', extra: true }]

  expect(parseProgressUpdate({ task: 'Ship it', steps })).toEqual({
    task: 'Ship it',
    steps: [{ title: 'Plan approved', state: 'done' }],
  })
  expect(parseProgressUpdate({ task: ' ', steps })).toBeUndefined()
  expect(parseProgressUpdate({ task: 'Ship it', steps: [{ title: 'Plan', state: 'finished' }] })).toBeUndefined()
  expect(parseProgressUpdate({ task: 'Ship it' })).toBeUndefined()
})
