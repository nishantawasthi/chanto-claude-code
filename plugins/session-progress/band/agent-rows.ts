import { displayColumns, formatElapsed, type FinishedAgent, type RunningAgent, type SessionEntry } from '../progress/progress-model'
import { ATTENTION_COLOR, BLOCKED_COLOR, DONE_COLOR, GAP, type BandRow } from './band-row'

type AgentRun = RunningAgent & Partial<FinishedAgent>

type TimeAxis = { startMs: number; endMs: number }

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

const OUTCOME_MARKS: Record<FinishedAgent['outcome'], { mark: string; word: string; color: string }> = {
  completed: { mark: '✓', word: '', color: DONE_COLOR },
  failed: { mark: '✗', word: 'failed: ', color: BLOCKED_COLOR },
  stopped: { mark: '✗', word: 'stopped: ', color: ATTENTION_COLOR },
}

const LANE_CELLS = 24
const MIN_LANE_MS = 60_000
const MIN_COLUMNS_FOR_LANE = 80
const MAX_ROWS_WITH_COMPLETED = 6
const ELAPSED_COLUMNS = 5
const ROW_INDENT = '  '

export function agentColor(agentType: string, sameTypeIndex: number): string {
  const nameCodeSum = Array.from(agentType).reduce((sum, character) => sum + (character.codePointAt(0) ?? 0), 0)
  const baseColor = AGENT_COLORS[agentType] ?? AGENT_PALETTE[nameCodeSum % AGENT_PALETTE.length] ?? TEXT_COLOR
  const isSecondShade = sameTypeIndex % 2 === 1

  return isSecondShade ? mixColors(baseColor, TEXT_COLOR, SECOND_SHADE_TOWARD_TEXT) : baseColor
}

export function agentRows(entry: SessionEntry, nowMs: number, widthColumns: number, rowsLeft: number): BandRow[] {
  const finishedAgents = entry.finishedAgents ?? []
  const completedAgents = finishedAgents.filter(agent => agent.outcome === 'completed')
  const openAgents: AgentRun[] = [...entry.agents, ...finishedAgents.filter(agent => agent.outcome !== 'completed')]
  const everyAgent = [...openAgents, ...completedAgents]
  if (rowsLeft < 1 || everyAgent.length === 0) return []

  const areCompletedShown = everyAgent.length <= Math.min(rowsLeft, MAX_ROWS_WITH_COMPLETED)
  const foldedCount = areCompletedShown ? 0 : completedAgents.length
  const listedAgents = areCompletedShown ? everyAgent : openAgents
  const hasSummary = foldedCount > 0 || listedAgents.length > rowsLeft
  const shownAgents = hasSummary ? listedAgents.slice(0, rowsLeft - 1) : listedAgents
  const rows = timelineRows(shownAgents, everyAgent, nowMs, widthColumns)
  if (!hasSummary) return rows

  return [...rows, summaryRow({ shownCount: shownAgents.length, hiddenCount: listedAgents.length - shownAgents.length, foldedCount })]
}

function timelineRows(shownAgents: AgentRun[], everyAgent: AgentRun[], nowMs: number, widthColumns: number): BandRow[] {
  const agentsByStart = everyAgent.toSorted((a, b) => a.startedAtMs - b.startedAtMs)
  const nameColumns = Math.max(0, ...shownAgents.map(agent => displayColumns(agent.agentType)))
  const firstStartMs = Math.min(...shownAgents.map(agent => agent.startedAtMs))
  const axis = { startMs: Math.min(firstStartMs, nowMs - MIN_LANE_MS), endMs: nowMs }

  return shownAgents.map(agent => {
    const color = agentColor(agent.agentType, indexAmongSameType(agentsByStart, agent))
    const lane = widthColumns >= MIN_COLUMNS_FOR_LANE ? [...laneOnAxis(agent, axis, color), { text: GAP }] : []

    return [...agentHead(agent, nowMs, { nameColumns, color }), ...lane, ...agentWork(agent)]
  })
}

function agentHead(agent: AgentRun, nowMs: number, { nameColumns, color }: { nameColumns: number; color: string }): BandRow {
  const elapsedMs = (agent.finishedAtMs ?? nowMs) - agent.startedAtMs
  const ending = agent.outcome && OUTCOME_MARKS[agent.outcome]
  const namePadding = ' '.repeat(nameColumns - displayColumns(agent.agentType))

  return [
    ending ? { text: `${ending.mark} `, color: ending.color } : { text: ROW_INDENT },
    { text: `${agent.agentType}${namePadding}`, color },
    { text: ` ${formatElapsed(elapsedMs).padStart(ELAPSED_COLUMNS)}`, isDim: true },
    { text: GAP },
  ]
}

function agentWork(agent: AgentRun): BandRow {
  const description = { text: agent.description, isDim: true }
  if (agent.outcome === undefined || agent.outcome === 'completed') return [description]

  const { word, color } = OUTCOME_MARKS[agent.outcome]

  return [{ text: word, color }, description]
}

function laneOnAxis(agent: AgentRun, axis: TimeAxis, color: string): BandRow {
  const cellMs = (axis.endMs - axis.startMs) / LANE_CELLS
  const startCell = Math.min(LANE_CELLS - 1, Math.floor((agent.startedAtMs - axis.startMs) / cellMs))
  const endCell = Math.max(startCell + 1, Math.round(((agent.finishedAtMs ?? axis.endMs) - axis.startMs) / cellMs))

  return [
    { text: '·'.repeat(startCell), isDim: true },
    { text: '━'.repeat(endCell - startCell), color },
    { text: '·'.repeat(LANE_CELLS - endCell), isDim: true },
  ]
}

function summaryRow({ shownCount, hiddenCount, foldedCount }: { shownCount: number; hiddenCount: number; foldedCount: number }): BandRow {
  const agentNoun = hiddenCount === 1 ? 'agent' : 'agents'
  const hiddenLabel = shownCount === 0 ? `${hiddenCount} ${agentNoun}` : `+${hiddenCount} more ${agentNoun}`
  const hidden = hiddenCount > 0 ? [{ text: `${ROW_INDENT}${hiddenLabel}`, isDim: true }] : []
  const foldedIndent = hiddenCount > 0 ? GAP : ''
  const folded = foldedCount > 0 ? [{ text: `${foldedIndent}${OUTCOME_MARKS.completed.mark} ${foldedCount} done`, color: DONE_COLOR }] : []

  return [...hidden, ...folded]
}

function indexAmongSameType(agents: AgentRun[], agent: AgentRun): number {
  return agents.filter(other => other.agentType === agent.agentType).indexOf(agent)
}

function mixColors(fromHex: string, towardHex: string, share: number): string {
  const channels = (hex: string) => [1, 3, 5].map(start => Number.parseInt(hex.slice(start, start + 2), 16))
  const toward = channels(towardHex)
  const mixed = channels(fromHex).map((channel, index) => Math.round(channel + ((toward[index] ?? channel) - channel) * share))

  return `#${mixed.map(channel => channel.toString(16).padStart(2, '0').toUpperCase()).join('')}`
}
