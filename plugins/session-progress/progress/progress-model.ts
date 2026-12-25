import type { FinishedAgent, ProgressStep, RunningAgent, SessionEntry, StepState } from '../types'

export type { FinishedAgent, ProgressStep, RunningAgent, SessionEntry, StepState }

export type ProgressPlan = { task: string; steps: ProgressStep[] }

export type OpenRequest = { ask: string; sinceMs?: number }

export type ProgressUpdate = { plan?: ProgressPlan; ask?: string }

export const STEP_MARKS: Record<StepState, string> = {
  waiting: '○',
  active: '◉',
  review: '◇',
  fixing: '✚',
  done: '●',
  blocked: '■',
}

const STATE_WORDS: Partial<Record<StepState, string>> = { review: 'in review', fixing: 'fixing', blocked: 'blocked' }

export const STEP_STATES = Object.keys(STEP_MARKS)

const SECONDS_PER_MINUTE = 60
const MINUTES_PER_HOUR = 60
const SECOND_MS = 1_000
const MINUTE_MS = SECONDS_PER_MINUTE * SECOND_MS
const HOUR_MS = MINUTES_PER_HOUR * MINUTE_MS
const ABANDONED_AGENT_AFTER_MS = 6 * HOUR_MS
// The session board shows a finished agent for the same time.
const FINISHED_AGENT_KEPT_MS = 15 * MINUTE_MS

const ELLIPSIS = '…'
const STEP_INDENT = '  '
const AGENT_MARK = '·'
const NO_TASK_TEXT = 'No task reported yet.'
const WIDE_CHARACTER_COLUMNS = 2
const EMOJI_CHARACTER = /\p{Extended_Pictographic}/u
const EAST_ASIAN_WIDE_CHARACTER =
  /[\u{1100}-\u{115f}\u{2e80}-\u{303e}\u{3041}-\u{33ff}\u{3400}-\u{4dbf}\u{4e00}-\u{9fff}\u{a000}-\u{a4cf}\u{ac00}-\u{d7a3}\u{f900}-\u{faff}\u{fe30}-\u{fe4f}\u{ff00}-\u{ff60}\u{ffe0}-\u{ffe6}\u{20000}-\u{3fffd}]/u
const ZERO_WIDTH_CHARACTER = /[\u{200d}\u{fe0e}\u{fe0f}]/u

/** An update without an ask withdraws the one sent before. */
export function applyProgressUpdate(entry: SessionEntry, { plan, ask }: ProgressUpdate, nowMs: number): SessionEntry {
  const { needsYou, ...entryWithoutRequest } = entry
  const plannedEntry = plan === undefined ? entryWithoutRequest : applyPlan(entryWithoutRequest, plan, nowMs)
  if (ask === undefined) return plannedEntry

  return { ...plannedEntry, needsYou: { ask, sinceMs: needsYou?.ask === ask ? needsYou.sinceMs : nowMs } }
}

function applyPlan(entry: SessionEntry, { task, steps }: ProgressPlan, nowMs: number): SessionEntry {
  const { finishedAtMs, blockedSinceMs, currentStepSinceMs, ...unfinishedEntry } = entry
  const startedStep = findStartedStep(steps)
  const isSameStartedStep = startedStep?.title === findStartedStep(entry.steps)?.title
  const blockedStep = findBlockedStep(steps)
  const isSameBlockedStep = blockedStep?.title === findBlockedStep(entry.steps)?.title

  return {
    ...unfinishedEntry,
    task,
    steps,
    ...(startedStep && { currentStepSinceMs: isSameStartedStep ? (currentStepSinceMs ?? nowMs) : nowMs }),
    ...(blockedStep && { blockedSinceMs: isSameBlockedStep ? (blockedSinceMs ?? nowMs) : nowMs }),
    ...(isEveryStepDone(steps) && { finishedAtMs: finishedAtMs ?? nowMs }),
  }
}

/** A blocked step counts as a request too, because a session on an older version reports nothing else. */
export function openRequestOf({ needsYou, steps, blockedSinceMs }: SessionEntry): OpenRequest | undefined {
  const blockedStep = findBlockedStep(steps)

  return needsYou ?? (blockedStep && { ask: blockedStep.title, sinceMs: blockedSinceMs })
}

export function closeRequest({ needsYou, blockedSinceMs, ...entry }: SessionEntry): SessionEntry {
  return { ...entry, steps: entry.steps.map(step => (step.state === 'blocked' ? { ...step, state: 'active' } : step)) }
}

export function addRunningAgent(entry: SessionEntry, agent: RunningAgent): SessionEntry {
  return {
    ...entry,
    agents: [...entry.agents.filter(running => running.id !== agent.id), agent],
    finishedAgents: (entry.finishedAgents ?? []).filter(finished => finished.id !== agent.id),
  }
}

export function finishRunningAgent(
  entry: SessionEntry,
  agentId: string,
  ending: Pick<FinishedAgent, 'finishedAtMs' | 'outcome'>,
): SessionEntry {
  const finishedAgent = entry.agents.find(agent => agent.id === agentId)
  if (finishedAgent === undefined) return entry

  return {
    ...entry,
    agents: entry.agents.filter(agent => agent.id !== agentId),
    finishedAgents: [...(entry.finishedAgents ?? []), { ...finishedAgent, ...ending }],
  }
}

export function dropOldAgents(entry: SessionEntry, nowMs: number): SessionEntry {
  return {
    ...entry,
    agents: entry.agents.filter(agent => nowMs - agent.startedAtMs <= ABANDONED_AGENT_AFTER_MS),
    finishedAgents: (entry.finishedAgents ?? []).filter(agent => nowMs - agent.finishedAtMs <= FINISHED_AGENT_KEPT_MS),
  }
}

/** Under a minute reads as an empty text, because the band redraws only every 30 seconds. */
export function formatWait(sinceMs: number | undefined, nowMs: number): string {
  if (sinceMs === undefined || nowMs - sinceMs < MINUTE_MS) return ''

  return ` ${formatElapsed(nowMs - sinceMs)}`
}

export function stepLabel(step: ProgressStep): string {
  const stateWord = STATE_WORDS[step.state]

  return stateWord === undefined ? step.title : `${stateWord}: ${step.title}`
}

export function formatElapsed(ms: number): string {
  const totalSeconds = Math.floor(ms / SECOND_MS)
  const totalMinutes = Math.floor(ms / MINUTE_MS)
  const hours = Math.floor(ms / HOUR_MS)

  if (totalSeconds < SECONDS_PER_MINUTE) return `${totalSeconds}s`
  if (totalMinutes < MINUTES_PER_HOUR) return `${totalMinutes}m`

  return `${hours}h${String(totalMinutes % MINUTES_PER_HOUR).padStart(2, '0')}m`
}

export function formatStepLines(entry: SessionEntry | null, nowMs: number, widthColumns: number): string[] {
  if (entry === null) return [NO_TASK_TEXT]

  const stepLines = entry.steps.map(step => `${STEP_INDENT}${STEP_MARKS[step.state]} ${stepLabel(step)}`)
  const agentLines = entry.agents.map(agent => `${STEP_INDENT}${AGENT_MARK} ${describeAgent(agent, nowMs)}`)
  const lines = [entry.task ?? NO_TASK_TEXT, ...stepLines, ...agentLines]

  return lines.map(line => truncateToColumns(line, widthColumns))
}

export function parseProgressUpdate(input: Readonly<Record<string, unknown>>): ProgressUpdate | undefined {
  const { task, steps, needsYou } = input
  const ask = typeof needsYou === 'string' && needsYou.trim() !== '' ? { ask: needsYou.trim() } : undefined
  if (task === undefined && steps === undefined) return ask

  if (typeof task !== 'string' || task.trim() === '') return undefined
  if (!Array.isArray(steps) || !steps.every(isProgressStep)) return undefined

  return { plan: { task, steps: steps.map(({ title, state }) => ({ title, state })) }, ...ask }
}

export function displayColumns(text: string): number {
  return Array.from(text).reduce((columns, character) => columns + characterColumns(character), 0)
}

function describeAgent(agent: RunningAgent, nowMs: number): string {
  const agentLabel = agent.description ? `${agent.agentType}: ${agent.description}` : agent.agentType

  return `${agentLabel} (${formatElapsed(nowMs - agent.startedAtMs)})`
}

function isProgressStep(candidate: unknown): candidate is ProgressStep {
  if (typeof candidate !== 'object' || candidate === null) return false

  const { title, state } = candidate as { title?: unknown; state?: unknown }

  return typeof title === 'string' && typeof state === 'string' && Object.hasOwn(STEP_MARKS, state)
}

/** The first step being worked on, review or fixing or blocked included, else the first one waiting. */
export function findCurrentStep(steps: ProgressStep[]): ProgressStep | undefined {
  return findStartedStep(steps) ?? steps.find(step => step.state === 'waiting')
}

function findStartedStep(steps: ProgressStep[]): ProgressStep | undefined {
  return steps.find(step => step.state !== 'done' && step.state !== 'waiting')
}

export function findBlockedStep(steps: ProgressStep[]): ProgressStep | undefined {
  return steps.find(step => step.state === 'blocked')
}

export function isEveryStepDone(steps: ProgressStep[]): boolean {
  return steps.length > 0 && steps.every(step => step.state === 'done')
}

function characterColumns(character: string): number {
  if (ZERO_WIDTH_CHARACTER.test(character)) return 0
  if (EMOJI_CHARACTER.test(character) || EAST_ASIAN_WIDE_CHARACTER.test(character)) return WIDE_CHARACTER_COLUMNS

  return 1
}

export function truncateToColumns(text: string, widthColumns: number): string {
  if (displayColumns(text) <= widthColumns) return text
  if (widthColumns < 1) return ''

  let truncated = ''

  for (const character of text) {
    if (displayColumns(truncated) + characterColumns(character) > widthColumns - 1) break
    truncated += character
  }

  return truncated + ELLIPSIS
}
