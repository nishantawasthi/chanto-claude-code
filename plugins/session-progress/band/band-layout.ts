import {
  displayColumns,
  findCurrentStep,
  formatWait,
  isEveryStepDone,
  STEP_MARKS,
  stepLabel,
  truncateToColumns,
  type ProgressStep,
  type SessionEntry,
  type StepState,
} from '../progress/progress-model'
import { agentRows } from './agent-rows'
import { ATTENTION_COLOR, BLOCKED_COLOR, DONE_COLOR, GAP, rowColumns, truncateRow, type BandRow } from './band-row'
import type { NeedsYouSession } from './needs-you'

export type Band = { rows: BandRow[] }

export type BandSize = { widthColumns: number; maxRows: number }

const STATE_COLORS: Record<StepState, string | undefined> = {
  done: DONE_COLOR,
  active: '#E8C56F',
  review: '#74CADA',
  fixing: '#D2A3EC',
  blocked: BLOCKED_COLOR,
  waiting: undefined,
}

const QUIET_MARK = '◌'
const QUIET_LABEL = 'gone quiet'

const FINISHED_BAND_VISIBLE_MS = 60_000
const MIN_TASK_COLUMNS = 12
const MIN_STEP_COLUMNS = 12
const MIN_COLUMNS_FOR_STATUS = 50
const MAX_STATUS_END_COLUMN = 120
const MAX_BLOCKED_STEP_COLUMNS = 40
const TASK_MARK = '✻ '
const DONE_LABEL = '✓ Done'

export function formatBand(
  entry: SessionEntry | null,
  nowMs: number,
  { widthColumns, maxRows }: BandSize,
  { isWorking, needsYou }: { isWorking: boolean; needsYou: NeedsYouSession[] },
): Band | undefined {
  if (maxRows < 1) return undefined

  const task = entry === null || isLongFinished(entry, nowMs) ? undefined : entry.task
  const isTaskShown = entry !== null && task !== undefined
  const taskRows = isTaskShown ? [taskRow(entry, task, nowMs, { widthColumns, isWorking })] : []
  const needsYouRows = needsYou.length > 0 && maxRows > taskRows.length ? [needsYouRow(needsYou, nowMs)] : []
  const agentRowsLeft = maxRows - taskRows.length - needsYouRows.length
  const rows = [...taskRows, ...(isTaskShown ? agentRows(entry, nowMs, widthColumns, agentRowsLeft) : []), ...needsYouRows]
  if (rows.length === 0) return undefined

  return { rows: rows.map(row => truncateRow(row, widthColumns)) }
}

function isLongFinished(entry: SessionEntry, nowMs: number): boolean {
  return entry.finishedAtMs !== undefined && nowMs - entry.finishedAtMs > FINISHED_BAND_VISIBLE_MS
}

function taskRow(
  entry: SessionEntry,
  task: string,
  nowMs: number,
  { widthColumns, isWorking }: { widthColumns: number; isWorking: boolean },
): BandRow {
  const status = widthColumns >= MIN_COLUMNS_FOR_STATUS ? sessionStatus(entry, nowMs, isWorking) : []
  const statusEndColumn = Math.min(widthColumns, MAX_STATUS_END_COLUMN)
  if (status.length === 0) return taskAndStep(entry, task, widthColumns)

  const taskColumns = statusEndColumn - rowColumns(status) - GAP.length
  const taskSegments = truncateRow(taskAndStep(entry, task, taskColumns), taskColumns)
  const padding = ' '.repeat(taskColumns - rowColumns(taskSegments))

  return [...taskSegments, { text: `${padding}${GAP}` }, ...status]
}

function sessionStatus(entry: SessionEntry, nowMs: number, isWorking: boolean): BandRow {
  if (isWorking || entry.agents.length > 0) return [{ text: 'working', isDim: true }]
  if (entry.finishedAtMs !== undefined) return []

  const label = entry.lastTurn?.isAnswered === false ? 'stopped' : 'Your turn'

  return [{ text: `${label}${formatWait(entry.lastTurn?.endedAtMs, nowMs)}`, color: ATTENTION_COLOR, isBold: true }]
}

function taskAndStep(entry: SessionEntry, task: string, widthColumns: number): BandRow {
  const progressWithLine = [{ text: GAP }, ...metroLine(entry.steps), ...stepCount(entry.steps, ' ')]
  const progressWithCount = [{ text: GAP }, ...stepCount(entry.steps, '')]
  const step = currentStep(entry.steps)
  const markColumns = displayColumns(TASK_MARK)

  const minStepColumns = Math.min(MIN_STEP_COLUMNS, rowColumns(step))
  const hasRoomForLine = markColumns + rowColumns(progressWithLine) + MIN_TASK_COLUMNS + minStepColumns <= widthColumns
  const progress = hasRoomForLine ? progressWithLine : progressWithCount
  const taskColumns = Math.max(MIN_TASK_COLUMNS, widthColumns - markColumns - rowColumns([...progress, ...step]))

  return [
    { text: TASK_MARK, color: DONE_COLOR },
    { text: truncateToColumns(task, taskColumns), isBold: true },
    ...progress,
    ...step,
  ]
}

function metroLine(steps: ProgressStep[]): BandRow {
  return steps.flatMap((step, index) => {
    const station = { text: STEP_MARKS[step.state], color: STATE_COLORS[step.state], isDim: step.state === 'waiting' }
    if (index === 0) return [station]

    const isTrackDone = steps[index - 1]?.state === 'done' && step.state === 'done'
    const track = isTrackDone ? { text: '━', color: STATE_COLORS.done } : { text: '─', isDim: true }

    return [track, station]
  })
}

function stepCount(steps: ProgressStep[], separator: string): BandRow {
  if (steps.length === 0) return []

  const doneCount = steps.filter(step => step.state === 'done').length

  return [{ text: `${separator}${doneCount}/${steps.length}`, isDim: true }]
}

function currentStep(steps: ProgressStep[]): BandRow {
  if (isEveryStepDone(steps)) return [{ text: `${GAP}${DONE_LABEL}`, color: DONE_COLOR }]

  const step = findCurrentStep(steps)
  if (step === undefined) return []

  return [{ text: GAP }, { text: stepLabel(step), color: STATE_COLORS[step.state] }]
}

function needsYouRow(sessions: NeedsYouSession[], nowMs: number): BandRow {
  const isEverySessionQuiet = sessions.every(session => session.kind === 'quiet')
  const sessionSegments = sessions.flatMap(session => {
    const isQuiet = session.kind === 'quiet'
    const mark = isQuiet ? QUIET_MARK : STEP_MARKS.blocked
    const color = isQuiet ? ATTENTION_COLOR : BLOCKED_COLOR

    return [
      { text: `${GAP}${mark} `, color },
      { text: session.sessionName, color, isBold: true },
      { text: `: ${needReason(session)}${formatWait(session.sinceMs, nowMs)}`, color },
    ]
  })

  return [{ text: '▲ Needs you', color: isEverySessionQuiet ? ATTENTION_COLOR : BLOCKED_COLOR, isBold: true }, ...sessionSegments]
}

function needReason(session: NeedsYouSession): string {
  if (session.kind === 'blocked') return truncateToColumns(session.stepTitle, MAX_BLOCKED_STEP_COLUMNS)

  return session.kind === 'quiet' ? QUIET_LABEL : session.kind
}
