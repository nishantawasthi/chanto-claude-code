import {
  displayColumns,
  findCurrentStep,
  formatElapsed,
  isEveryStepDone,
  STEP_EMOJIS,
  truncateToColumns,
  type ProgressStep,
  type RunningAgent,
  type SessionEntry,
  type StepState,
} from '../progress/progress-model'
import type { NeedsYouSession } from './needs-you'

export type BandSegment = { text: string; color?: string; isDim?: boolean; isBold?: boolean }

export type BandRow = BandSegment[]

export type Band = { rows: BandRow[] }

export type BandSize = { widthColumns: number; maxRows: number }

const STATE_COLORS: Record<StepState, string | undefined> = {
  done: '#8FD39A',
  active: '#E8C56F',
  review: '#74CADA',
  fixing: '#D2A3EC',
  blocked: '#F48C8C',
  waiting: undefined,
}
const QUIET_COLOR = '#F2A05A'
const ELAPSED_COLOR = STATE_COLORS.active

const STATIONS: Record<StepState, string> = {
  done: '●',
  active: '◉',
  review: '◎',
  fixing: '◍',
  blocked: '■',
  waiting: '○',
}
const NEEDS_YOU_MARKS: Record<NeedsYouSession['kind'], { mark: string; label: string; color: string }> = {
  blocked: { mark: STATIONS.blocked, label: 'blocked', color: STATE_COLORS.blocked ?? QUIET_COLOR },
  quiet: { mark: '◌', label: 'gone quiet', color: QUIET_COLOR },
}

// The agent colours are shared with the session-board page, which keeps its own copy of this table.
const AGENT_COLORS: Record<string, string> = {
  coder: '#74CADA',
  'ui-designer': '#F0A6CA',
  'ui-reviewer': '#C8B8F8',
  'code-reviewer': '#D9C8A0',
  researcher: '#7DD3C0',
}
const AGENT_PALETTE = Object.values(AGENT_COLORS)
const TEXT_COLOR = '#E4E8EF'
const SECOND_SHADE_TOWARD_TEXT = 0.55

const FINISHED_BAND_VISIBLE_MS = 60_000
const LANE_WINDOW_MS = 60 * 60_000
const LANE_CELLS = 30
const MIN_TASK_COLUMNS = 12
const MIN_STEP_COLUMNS = 12
const MIN_COLUMNS_FOR_LANE = 80
const ROW_INDENT = '  '
const GAP = '  '
const TASK_MARK = '✻ '
const IDLE_LABEL = 'idle'
const DONE_LABEL = 'Done'

export function formatBand(
  entry: SessionEntry,
  nowMs: number,
  { widthColumns, maxRows }: BandSize,
  { isWorking, needsYou }: { isWorking: boolean; needsYou: NeedsYouSession[] },
): Band | undefined {
  if (entry.task === undefined || maxRows < 1) return undefined
  if (entry.finishedAtMs !== undefined && nowMs - entry.finishedAtMs > FINISHED_BAND_VISIBLE_MS) return undefined

  // Idle: the step is unfinished but no turn runs and no agent works on it, so the band draws dim.
  const isIdle = !isWorking && entry.agents.length === 0 && entry.finishedAtMs === undefined
  const needsYouRows = needsYou.length > 0 && maxRows > 1 ? [needsYouRow(needsYou)] : []
  const agentRowsLeft = maxRows - 1 - needsYouRows.length
  const rows = [taskRow(entry, entry.task, widthColumns, isIdle), ...agentRows(entry.agents, nowMs, widthColumns, agentRowsLeft), ...needsYouRows]

  return { rows: rows.map(row => truncateRow(row, widthColumns)) }
}

export function agentColor(agentType: string, sameTypeIndex: number): string {
  const nameCodeSum = Array.from(agentType).reduce((sum, character) => sum + (character.codePointAt(0) ?? 0), 0)
  const baseColor = AGENT_COLORS[agentType] ?? AGENT_PALETTE[nameCodeSum % AGENT_PALETTE.length] ?? TEXT_COLOR
  const isSecondShade = sameTypeIndex % 2 === 1

  return isSecondShade ? mixColors(baseColor, TEXT_COLOR, SECOND_SHADE_TOWARD_TEXT) : baseColor
}

export function rowText(row: BandRow): string {
  return row.map(segment => segment.text).join('')
}

function taskRow(entry: SessionEntry, task: string, widthColumns: number, isIdle: boolean): BandRow {
  const progressWithLine = [{ text: GAP }, ...metroLine(entry.steps), ...stepCount(entry.steps, ' ')]
  const progressWithCount = [{ text: GAP }, ...stepCount(entry.steps, '')]
  const step = currentStep(entry, isIdle)
  const minStepColumns = Math.min(MIN_STEP_COLUMNS, displayColumns(rowText(step)))
  const lineColumns = displayColumns(TASK_MARK + rowText(progressWithLine))
  const hasRoomForLine = lineColumns + MIN_TASK_COLUMNS + minStepColumns <= widthColumns
  const progress = hasRoomForLine ? progressWithLine : progressWithCount
  const taskColumns = Math.max(MIN_TASK_COLUMNS, widthColumns - displayColumns(TASK_MARK + rowText([...progress, ...step])))
  const row = [
    { text: TASK_MARK, color: STATE_COLORS.done },
    { text: truncateToColumns(task, taskColumns), isBold: true },
    ...progress,
    ...step,
  ]

  return isIdle ? row.map(dimUnlessBlocked) : row
}

function metroLine(steps: ProgressStep[]): BandRow {
  return steps.flatMap((step, index) => {
    const station = { text: STATIONS[step.state], color: STATE_COLORS[step.state], isDim: step.state === 'waiting' }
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

function currentStep(entry: SessionEntry, isIdle: boolean): BandRow {
  const idleSuffix = isIdle ? [{ text: ` ${IDLE_LABEL}`, isDim: true }] : []
  if (entry.steps.length === 0) return idleSuffix
  if (isEveryStepDone(entry.steps)) return [{ text: `${GAP}${STEP_EMOJIS.done} ${DONE_LABEL}`, color: STATE_COLORS.done }]

  const step = findCurrentStep(entry.steps)
  if (step === undefined) return idleSuffix

  const titleColor = step.state === 'blocked' ? STATE_COLORS.blocked : undefined

  return [
    { text: `${GAP}${STEP_EMOJIS[step.state]} `, color: STATE_COLORS[step.state] },
    { text: step.title, color: titleColor },
    ...idleSuffix,
  ]
}

function agentRows(agents: RunningAgent[], nowMs: number, widthColumns: number, rowsLeft: number): BandRow[] {
  if (rowsLeft < 1 || agents.length === 0) return []

  const doesEveryAgentFit = agents.length <= rowsLeft
  const shownAgents = doesEveryAgentFit ? agents : agents.slice(0, rowsLeft - 1)
  const nameColumns = Math.max(0, ...shownAgents.map(agent => displayColumns(agent.agentType)))
  const hasLane = widthColumns >= MIN_COLUMNS_FOR_LANE
  const rows = shownAgents.map(agent =>
    agentRow(agent, sameTypeIndex(agents, agent), nowMs, { nameColumns, hasLane }),
  )
  if (doesEveryAgentFit) return rows

  const hiddenCount = agents.length - shownAgents.length

  return [...rows, [{ text: `${ROW_INDENT}+${hiddenCount} more agents`, isDim: true }]]
}

function agentRow(
  agent: RunningAgent,
  typeIndex: number,
  nowMs: number,
  { nameColumns, hasLane }: { nameColumns: number; hasLane: boolean },
): BandRow {
  const color = agentColor(agent.agentType, typeIndex)
  const elapsedMs = nowMs - agent.startedAtMs
  const lane = hasLane ? [...lastHourLane(elapsedMs, color), { text: GAP }] : []

  return [
    { text: ROW_INDENT },
    { text: agent.agentType.padEnd(nameColumns), color },
    { text: ' ' },
    { text: formatElapsed(elapsedMs).padEnd(5), color: ELAPSED_COLOR },
    { text: GAP },
    ...lane,
    { text: agent.description, isDim: true },
  ]
}

function lastHourLane(elapsedMs: number, color: string): BandRow {
  const cellMs = LANE_WINDOW_MS / LANE_CELLS
  const filledCells = Math.min(LANE_CELLS, Math.max(1, Math.ceil(elapsedMs / cellMs)))

  return [
    { text: `┊${'┈'.repeat(LANE_CELLS - filledCells)}`, isDim: true },
    { text: '▆'.repeat(filledCells), color },
    { text: '┊ now', isDim: true },
  ]
}

function sameTypeIndex(agents: RunningAgent[], agent: RunningAgent): number {
  return agents.filter(other => other.agentType === agent.agentType).indexOf(agent)
}

function needsYouRow(sessions: NeedsYouSession[]): BandRow {
  const hasBlocked = sessions.some(session => session.kind === 'blocked')
  const headColor = hasBlocked ? NEEDS_YOU_MARKS.blocked.color : QUIET_COLOR
  const sessionSegments = sessions.flatMap(session => {
    const { mark, label, color } = NEEDS_YOU_MARKS[session.kind]
    return [{ text: `${GAP}${mark} `, color }, { text: session.sessionName, color, isBold: true }, { text: ` ${label}`, color }]
  })

  return [{ text: '▲ Needs you', color: headColor, isBold: true }, ...sessionSegments]
}

function dimUnlessBlocked(segment: BandSegment): BandSegment {
  if (segment.color === STATE_COLORS.blocked) return segment

  const { color, ...uncolored } = segment

  return { ...uncolored, isDim: true }
}

function truncateRow(row: BandRow, widthColumns: number): BandRow {
  const truncated: BandRow = []
  let columnsLeft = widthColumns

  for (const segment of row) {
    if (columnsLeft <= 0) break

    const text = truncateToColumns(segment.text, columnsLeft)
    columnsLeft -= displayColumns(text)
    truncated.push({ ...segment, text })
  }

  return truncated.filter(segment => segment.text !== '')
}

function mixColors(fromHex: string, towardHex: string, share: number): string {
  const channels = (hex: string) => [1, 3, 5].map(start => Number.parseInt(hex.slice(start, start + 2), 16))
  const toward = channels(towardHex)
  const mixed = channels(fromHex).map((channel, index) => Math.round(channel + ((toward[index] ?? channel) - channel) * share))

  return `#${mixed.map(channel => channel.toString(16).padStart(2, '0').toUpperCase()).join('')}`
}
