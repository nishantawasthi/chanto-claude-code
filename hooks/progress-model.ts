import type { ProgressStep, RunningAgent, SessionEntry, StepState } from '../types'

export type { ProgressStep, RunningAgent, SessionEntry, StepState }

export type ProgressUpdate = { task: string; steps: ProgressStep[] }

export type Freshness = 'fresh' | 'stale' | 'gone'

const STEP_EMOJIS: Record<StepState, string> = {
  waiting: '⏳',
  active: '🔨',
  review: '🔍',
  fixing: '🔧',
  done: '✅',
  blocked: '⛔',
}

export const STEP_STATES = Object.keys(STEP_EMOJIS)

const SECONDS_PER_MINUTE = 60
const MINUTES_PER_HOUR = 60
const SECOND_MS = 1_000
const MINUTE_MS = SECONDS_PER_MINUTE * SECOND_MS
const HOUR_MS = MINUTES_PER_HOUR * MINUTE_MS
const FINISHED_BAND_VISIBLE_MS = MINUTE_MS
const STALE_AFTER_MS = 2 * MINUTE_MS
const GONE_AFTER_MS = 10 * MINUTE_MS
const ABANDONED_AGENT_AFTER_MS = 6 * HOUR_MS

const NOW_COLUMN_MIN_COLUMNS = 24
const COLUMN_GAP = '  '
const ELLIPSIS = '…'
const STEP_INDENT = '  '
const AGENT_MARK = '·'
const IDLE_LABEL = 'idle'
const NO_TASK_TEXT = 'No task reported yet.'
const WIDE_CHARACTER_COLUMNS = 2
const EMOJI_CHARACTER = /\p{Extended_Pictographic}/u
const EAST_ASIAN_WIDE_CHARACTER =
  /[\u{1100}-\u{115f}\u{2e80}-\u{303e}\u{3041}-\u{33ff}\u{3400}-\u{4dbf}\u{4e00}-\u{9fff}\u{a000}-\u{a4cf}\u{ac00}-\u{d7a3}\u{f900}-\u{faff}\u{fe30}-\u{fe4f}\u{ff00}-\u{ff60}\u{ffe0}-\u{ffe6}\u{20000}-\u{3fffd}]/u
const ZERO_WIDTH_CHARACTER = /[\u{200d}\u{fe0e}\u{fe0f}]/u

export function applyProgressUpdate(
  entry: SessionEntry,
  update: ProgressUpdate,
  nowMs: number,
): SessionEntry {
  const { finishedAtMs, ...unfinishedEntry } = entry
  const updatedEntry = { ...unfinishedEntry, task: update.task, steps: update.steps }

  if (!isEveryStepDone(update.steps)) return updatedEntry

  return { ...updatedEntry, finishedAtMs: finishedAtMs ?? nowMs }
}

export function addRunningAgent(entry: SessionEntry, agent: RunningAgent): SessionEntry {
  return { ...entry, agents: [...entry.agents.filter(running => running.id !== agent.id), agent] }
}

export function removeRunningAgent(entry: SessionEntry, agentId: string): SessionEntry {
  return { ...entry, agents: entry.agents.filter(agent => agent.id !== agentId) }
}

export function dropAbandonedAgents(entry: SessionEntry, nowMs: number): SessionEntry {
  const liveAgents = entry.agents.filter(agent => nowMs - agent.startedAtMs <= ABANDONED_AGENT_AFTER_MS)

  return { ...entry, agents: liveAgents }
}

export function formatElapsed(ms: number): string {
  const totalSeconds = Math.floor(ms / SECOND_MS)
  const totalMinutes = Math.floor(ms / MINUTE_MS)
  const hours = Math.floor(ms / HOUR_MS)

  if (totalSeconds < SECONDS_PER_MINUTE) return `${totalSeconds}s`
  if (totalMinutes < MINUTES_PER_HOUR) return `${totalMinutes}m`

  return `${hours}h${String(totalMinutes % MINUTES_PER_HOUR).padStart(2, '0')}m`
}

export type BandText = { text: string; isIdle: boolean }

/** isIdle: the step is unfinished but no turn runs and no agent works on it, so the band draws dim. */
export function formatBand(
  entry: SessionEntry,
  nowMs: number,
  widthColumns: number,
  { isWorking }: { isWorking: boolean },
): BandText | undefined {
  if (entry.task === undefined) return undefined
  if (entry.finishedAtMs !== undefined && nowMs - entry.finishedAtMs > FINISHED_BAND_VISIBLE_MS) return undefined

  const isIdle = !isWorking && entry.agents.length === 0 && entry.finishedAtMs === undefined
  const currentLabel = currentStepLabel(entry)
  const stepLabel = isIdle && currentLabel ? `${currentLabel} ${IDLE_LABEL}` : currentLabel
  const agentLabels = entry.agents.map(agent => `${agent.agentType} ${formatElapsed(nowMs - agent.startedAtMs)}`)
  const headline = [`◆ ${entry.task}`, stepCount(entry.steps), ...(stepLabel ? [stepLabel] : [])].join('  ')
  const band = [headline, ...agentLabels].join('  ·  ')

  return { text: truncateToColumns(band, widthColumns), isIdle }
}

export function entryFreshness(entry: SessionEntry, nowMs: number): Freshness {
  const heartbeatAgeMs = nowMs - entry.heartbeatAtMs

  if (heartbeatAgeMs > GONE_AFTER_MS) return 'gone'
  if (heartbeatAgeMs > STALE_AFTER_MS) return 'stale'

  return 'fresh'
}

export function buildSessionRows(entries: SessionEntry[], nowMs: number, widthColumns: number): string[] {
  const header: SessionCells = { name: 'Session', state: 'State', step: 'Step', now: 'Now' }
  const sessionCells = entries
    .filter(entry => entryFreshness(entry, nowMs) !== 'gone')
    .map(entry => describeSession(entry, nowMs))
    .sort(busyFirstThenByName)
  const allCells = [header, ...sessionCells]

  const stateColumns = widestColumns(allCells.map(cells => cells.state))
  const stepColumns = widestColumns(allCells.map(cells => cells.step))
  const fixedColumns = stateColumns + stepColumns + 2 * COLUMN_GAP.length
  const nameColumns = Math.min(widestColumns(allCells.map(cells => cells.name)), widthColumns - fixedColumns)
  const nowColumns = widthColumns - fixedColumns - nameColumns - COLUMN_GAP.length
  const isNowColumnShown = nowColumns >= NOW_COLUMN_MIN_COLUMNS

  return allCells.map(cells => {
    const rowCells = [
      padToColumns(truncateToColumns(cells.name, nameColumns), nameColumns),
      padToColumns(cells.state, stateColumns),
      padToColumns(cells.step, stepColumns),
      ...(isNowColumnShown ? [cells.now] : []),
    ]

    return truncateToColumns(rowCells.join(COLUMN_GAP).trimEnd(), widthColumns)
  })
}

export function formatStepLines(entry: SessionEntry | null, nowMs: number, widthColumns: number): string[] {
  if (entry === null) return [NO_TASK_TEXT]

  const stepLines = entry.steps.map(step => `${STEP_INDENT}${STEP_EMOJIS[step.state]} ${step.title}`)
  const agentLines = entry.agents.map(agent => `${STEP_INDENT}${AGENT_MARK} ${describeAgent(agent, nowMs)}`)
  const lines = [entry.task ?? NO_TASK_TEXT, ...stepLines, ...agentLines]

  return lines.map(line => truncateToColumns(line, widthColumns))
}

export function parseProgressUpdate(input: Readonly<Record<string, unknown>>): ProgressUpdate | undefined {
  const { task, steps } = input
  if (typeof task !== 'string' || task.trim() === '') return undefined
  if (!Array.isArray(steps) || !steps.every(isProgressStep)) return undefined

  return { task, steps: steps.map(({ title, state }) => ({ title, state })) }
}

export function displayColumns(text: string): number {
  return Array.from(text).reduce((columns, character) => columns + characterColumns(character), 0)
}

type SessionCells = { name: string; state: string; step: string; now: string }

function describeSession(entry: SessionEntry, nowMs: number): SessionCells {
  const isStale = entryFreshness(entry, nowMs) === 'stale'
  const busyState = entry.isBusy ? 'busy' : 'idle'

  return {
    name: entry.sessionName,
    state: isStale ? 'stale' : busyState,
    step: entry.task === undefined ? '' : stepCount(entry.steps),
    now: describeCurrentWork(entry, nowMs),
  }
}

function describeCurrentWork(entry: SessionEntry, nowMs: number): string {
  const [firstAgent] = entry.agents

  if (firstAgent) return describeAgent(firstAgent, nowMs)

  return currentStepLabel(entry) ?? ''
}

function describeAgent(agent: RunningAgent, nowMs: number): string {
  const agentLabel = agent.description ? `${agent.agentType}: ${agent.description}` : agent.agentType

  return `${agentLabel} (${formatElapsed(nowMs - agent.startedAtMs)})`
}

export function isProgressStep(candidate: unknown): candidate is ProgressStep {
  if (typeof candidate !== 'object' || candidate === null) return false

  const { title, state } = candidate as { title?: unknown; state?: unknown }

  return typeof title === 'string' && typeof state === 'string' && Object.hasOwn(STEP_EMOJIS, state)
}

function busyFirstThenByName(left: SessionCells, right: SessionCells): number {
  const busyOrder = Number(right.state === 'busy') - Number(left.state === 'busy')

  return busyOrder || left.name.localeCompare(right.name)
}

function currentStepLabel(entry: SessionEntry): string | undefined {
  if (entry.steps.length === 0) return undefined
  if (isEveryStepDone(entry.steps)) return `${STEP_EMOJIS.done} Done`

  const currentStep =
    entry.steps.find(step => step.state !== 'done' && step.state !== 'waiting') ??
    entry.steps.find(step => step.state === 'waiting')

  return currentStep && `${STEP_EMOJIS[currentStep.state]} ${currentStep.title}`
}

function stepCount(steps: ProgressStep[]): string {
  const doneCount = steps.filter(step => step.state === 'done').length

  return `${doneCount}/${steps.length}`
}

function isEveryStepDone(steps: ProgressStep[]): boolean {
  return steps.length > 0 && steps.every(step => step.state === 'done')
}

function characterColumns(character: string): number {
  if (ZERO_WIDTH_CHARACTER.test(character)) return 0
  if (EMOJI_CHARACTER.test(character) || EAST_ASIAN_WIDE_CHARACTER.test(character)) return WIDE_CHARACTER_COLUMNS

  return 1
}

function widestColumns(cells: string[]): number {
  return Math.max(...cells.map(displayColumns))
}

function padToColumns(text: string, widthColumns: number): string {
  return text + ' '.repeat(Math.max(0, widthColumns - displayColumns(text)))
}

function truncateToColumns(text: string, widthColumns: number): string {
  if (displayColumns(text) <= widthColumns) return text
  if (widthColumns < 1) return ''

  let truncated = ''

  for (const character of text) {
    if (displayColumns(truncated) + characterColumns(character) > widthColumns - 1) break
    truncated += character
  }

  return truncated + ELLIPSIS
}
