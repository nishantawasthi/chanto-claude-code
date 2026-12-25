import { displayColumns, formatElapsed, type FinishedAgent, type RunningAgent, type SessionEntry } from '../progress/progress-model'
import { ATTENTION_COLOR, BLOCKED_COLOR, DONE_COLOR, GAP, type BandRow } from './band-row'

type AgentRun = RunningAgent & Partial<FinishedAgent>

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

const BAR_CELLS = 16
const MIN_FULL_BAR_MS = 60_000
const MIN_COLUMNS_FOR_BAR = 80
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
  const rows = agentBarRows(shownAgents, everyAgent, nowMs, widthColumns)
  if (!hasSummary) return rows

  return [...rows, summaryRow({ shownCount: shownAgents.length, hiddenCount: listedAgents.length - shownAgents.length, foldedCount })]
}

function agentBarRows(shownAgents: AgentRun[], everyAgent: AgentRun[], nowMs: number, widthColumns: number): BandRow[] {
  const agentsByStart = everyAgent.toSorted((a, b) => a.startedAtMs - b.startedAtMs)
  const nameColumns = Math.max(0, ...shownAgents.map(agent => displayColumns(agent.agentType)))
  const fullBarMs = Math.max(MIN_FULL_BAR_MS, ...shownAgents.map(agent => runTimeMs(agent, nowMs)))

  return shownAgents.map(agent => {
    const color = agentColor(agent.agentType, indexAmongSameType(agentsByStart, agent))
    const barShare = runTimeMs(agent, nowMs) / fullBarMs
    const bar = widthColumns >= MIN_COLUMNS_FOR_BAR ? [{ text: `${runBar(agent, barShare)}${GAP}`, color }] : []

    return [...agentHead(agent, nowMs, { nameColumns, color }), ...bar, ...agentWork(agent)]
  })
}

function runTimeMs(agent: AgentRun, nowMs: number): number {
  return (agent.finishedAtMs ?? nowMs) - agent.startedAtMs
}

function agentHead(agent: AgentRun, nowMs: number, { nameColumns, color }: { nameColumns: number; color: string }): BandRow {
  const ending = agent.outcome && OUTCOME_MARKS[agent.outcome]
  const namePadding = ' '.repeat(nameColumns - displayColumns(agent.agentType))

  return [
    ending ? { text: `${ending.mark} `, color: ending.color } : { text: ROW_INDENT },
    { text: `${agent.agentType}${namePadding}`, color },
    { text: ` ${formatElapsed(runTimeMs(agent, nowMs)).padStart(ELAPSED_COLUMNS)}`, isDim: true },
    { text: GAP },
  ]
}

function agentWork(agent: AgentRun): BandRow {
  const description = { text: agent.description, isDim: true }
  if (agent.outcome === undefined || agent.outcome === 'completed') return [description]

  const { word, color } = OUTCOME_MARKS[agent.outcome]

  return [{ text: word, color }, description]
}

function runBar(agent: AgentRun, share: number): string {
  const cells = Math.max(1, Math.round(share * BAR_CELLS))
  const isRunning = agent.finishedAtMs === undefined
  const bar = isRunning ? `${'━'.repeat(cells - 1)}▶` : '━'.repeat(cells)

  return bar.padEnd(BAR_CELLS)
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
