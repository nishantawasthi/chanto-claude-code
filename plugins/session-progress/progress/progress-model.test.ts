import { expect, test } from 'claude-code/testing'

import {
  addRunningAgent,
  applyProgressUpdate,
  closeRequest,
  displayColumns,
  dropOldAgents,
  finishRunningAgent,
  formatElapsed,
  formatStepLines,
  parseProgressUpdate,
  type ProgressStep,
  type SessionEntry,
} from './progress-model'

const NOW_MS = 1_800_000_000_000
const SECOND_MS = 1_000
const MINUTE_MS = 60 * SECOND_MS
const HOUR_MS = 60 * MINUTE_MS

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

test('a step reopened after all were done clears the finished time', () => {
  const finished = applyProgressUpdate(sessionEntry(), { plan: { task: 'Task', steps: ALL_DONE_STEPS } }, NOW_MS)
  const reopened = applyProgressUpdate(finished, { plan: { task: 'Task', steps: REVIEW_STEPS } }, NOW_MS)

  expect(finished.finishedAtMs).toBe(NOW_MS)
  expect(reopened.finishedAtMs).toBeUndefined()
})

test('a blocked step keeps its start until another step blocks or none does', () => {
  const stepsBlockedOn = (title: string): ProgressStep[] => [{ title, state: 'blocked' }]
  const blocked = applyProgressUpdate(sessionEntry(), { plan: { task: 'Task', steps: stepsBlockedOn('Pick a name') } }, NOW_MS)
  const sentAgain = applyProgressUpdate(blocked, { plan: { task: 'Task', steps: stepsBlockedOn('Pick a name') } }, NOW_MS + MINUTE_MS)
  const blockedElsewhere = applyProgressUpdate(sentAgain, { plan: { task: 'Task', steps: stepsBlockedOn('Pick a colour') } }, NOW_MS + MINUTE_MS)
  const unblocked = applyProgressUpdate(sentAgain, { plan: { task: 'Task', steps: REVIEW_STEPS } }, NOW_MS + MINUTE_MS)

  expect(sentAgain.blockedSinceMs).toBe(NOW_MS)
  expect(blockedElsewhere.blockedSinceMs).toBe(NOW_MS + MINUTE_MS)
  expect(unblocked.blockedSinceMs).toBeUndefined()
})

test('a finished agent moves to the finished ones, and an unknown one changes nothing', () => {
  const running = addRunningAgent(sessionEntry(), reviewerAgent(NOW_MS - MINUTE_MS))
  const ending = { finishedAtMs: NOW_MS, outcome: 'failed' } as const
  const finished = finishRunningAgent(running, 'agent-1', ending)

  expect(finished.agents).toEqual([])
  expect(finished.finishedAgents).toEqual([{ ...reviewerAgent(NOW_MS - MINUTE_MS), ...ending }])
  expect(finishRunningAgent(running, 'agent-unknown', ending)).toBe(running)
})

test('running agents drop after 6 hours and finished ones after 15 minutes', () => {
  const finishedAt = (id: string, finishedAtMs: number) => ({ ...reviewerAgent(NOW_MS - HOUR_MS), id, finishedAtMs, outcome: 'completed' }) as const
  const entry = sessionEntry({
    agents: [{ ...reviewerAgent(NOW_MS - 1 * HOUR_MS), id: 'recent' }, { ...reviewerAgent(NOW_MS - 7 * HOUR_MS), id: 'abandoned' }],
    finishedAgents: [finishedAt('just-finished', NOW_MS - 15 * MINUTE_MS), finishedAt('long-finished', NOW_MS - 16 * MINUTE_MS)],
  })
  const kept = dropOldAgents(entry, NOW_MS)

  expect(kept.agents.map(agent => agent.id)).toEqual(['recent'])
  expect(kept.finishedAgents?.map(agent => agent.id)).toEqual(['just-finished'])
})

test('East Asian wide characters count as two columns, half-width kana as one', () => {
  expect(displayColumns('日本語')).toBe(6)
  expect(displayColumns('カタカナ')).toBe(8)
  expect(displayColumns('ＡＢ')).toBe(4)
  expect(displayColumns('ｱ')).toBe(1)
})

test('the steps pane lists the task, each step with its mark, then each running agent', () => {
  const entry = sessionEntry({
    task: 'Keyboard-first Mac',
    steps: REVIEW_STEPS.slice(1, 3),
    agents: [reviewerAgent(NOW_MS - 4 * MINUTE_MS)],
  })

  expect(formatStepLines(entry, NOW_MS, 80)).toEqual([
    'Keyboard-first Mac',
    '  ● Plan approved',
    '  ◇ in review: Code review',
    '  · code-reviewer: Review the diff (4m)',
  ])
  expect(formatStepLines(sessionEntry(), NOW_MS, 80)).toEqual(['No task reported yet.'])
  expect(formatStepLines(null, NOW_MS, 80)).toEqual(['No task reported yet.'])
})

test('a progress update needs a task and steps with known states', () => {
  const steps = [{ title: 'Plan approved', state: 'done', extra: true }]

  expect(parseProgressUpdate({ task: 'Ship it', steps })).toEqual({
    plan: { task: 'Ship it', steps: [{ title: 'Plan approved', state: 'done' }] },
  })
  expect(parseProgressUpdate({ task: ' ', steps })).toBeUndefined()
  expect(parseProgressUpdate({ task: 'Ship it', steps: [{ title: 'Plan', state: 'finished' }] })).toBeUndefined()
  expect(parseProgressUpdate({ task: 'Ship it' })).toBeUndefined()
})

test('a progress update may say what the session needs, with a plan or alone, and a blank need is ignored', () => {
  const plan = { task: 'Ship it', steps: [{ title: 'Plan approved', state: 'done' }] }

  expect(parseProgressUpdate({ needsYou: ' pick a mockup ' })).toEqual({ ask: 'pick a mockup' })
  expect(parseProgressUpdate({ ...plan, needsYou: 'pick a mockup' })).toEqual({ plan, ask: 'pick a mockup' })
  expect(parseProgressUpdate({ ...plan, needsYou: ' ' })).toEqual({ plan })
  expect(parseProgressUpdate({ needsYou: ' ' })).toBeUndefined()
  expect(parseProgressUpdate({ needsYou: 5 })).toBeUndefined()
})

test('the current step keeps its start while it stays the started one, whatever its state', () => {
  const updateAt = (entry: SessionEntry, steps: ProgressStep[], minutes: number) =>
    applyProgressUpdate(entry, { plan: { task: 'Task', steps } }, NOW_MS + minutes * MINUTE_MS)
  const building = updateAt(sessionEntry(), [{ title: 'Build', state: 'active' }], 0)
  const fixing = updateAt(building, [{ title: 'Build', state: 'fixing' }], 5)
  const shipping = updateAt(fixing, [{ title: 'Build', state: 'done' }, { title: 'Ship', state: 'active' }], 9)
  const betweenSteps = updateAt(fixing, [{ title: 'Build', state: 'done' }, { title: 'Ship', state: 'waiting' }], 9)

  expect(fixing.currentStepSinceMs).toBe(NOW_MS)
  expect(shipping.currentStepSinceMs).toBe(NOW_MS + 9 * MINUTE_MS)
  expect(betweenSteps.currentStepSinceMs).toBeUndefined()
})

test('a request sent again keeps its start, and an update without one withdraws it', () => {
  const asked = applyProgressUpdate(sessionEntry(), { ask: 'pick a mockup' }, NOW_MS)
  const askedAgain = applyProgressUpdate(asked, { ask: 'pick a mockup' }, NOW_MS + MINUTE_MS)
  const askedElse = applyProgressUpdate(asked, { ask: 'approve the plan' }, NOW_MS + MINUTE_MS)
  const withdrawn = applyProgressUpdate(asked, { plan: { task: 'Task', steps: REVIEW_STEPS } }, NOW_MS + MINUTE_MS)

  expect(askedAgain.needsYou).toEqual({ ask: 'pick a mockup', sinceMs: NOW_MS })
  expect(askedElse.needsYou).toEqual({ ask: 'approve the plan', sinceMs: NOW_MS + MINUTE_MS })
  expect(withdrawn.needsYou).toBeUndefined()
})

test('an answer closes the request and turns a blocked step active again', () => {
  const asking = sessionEntry({
    steps: [{ title: 'Your call', state: 'blocked' }, { title: 'Build', state: 'waiting' }],
    blockedSinceMs: NOW_MS,
    needsYou: { ask: 'round up or down', sinceMs: NOW_MS },
  })
  const answered = closeRequest(asking)

  expect(answered.needsYou).toBeUndefined()
  expect(answered.blockedSinceMs).toBeUndefined()
  expect(answered.steps).toEqual([{ title: 'Your call', state: 'active' }, { title: 'Build', state: 'waiting' }])
})
