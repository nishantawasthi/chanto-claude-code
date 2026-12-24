import { expect, test } from 'claude-code/testing'

import { agentColor } from './agent-rows'
import { formatBand, type Band, type BandSize } from './band-layout'
import { rowText } from './band-row'
import type { NeedsYouSession } from './needs-you'
import { displayColumns, type FinishedAgent, type ProgressStep, type RunningAgent, type SessionEntry } from '../progress/progress-model'

const NOW_MS = 1_800_000_000_000
const SECOND_MS = 1_000
const MINUTE_MS = 60 * SECOND_MS
const WIDE: BandSize = { widthColumns: 120, maxRows: 6 }
const WORKING = { isWorking: true, needsYou: [] }
const NOT_WORKING = { isWorking: false, needsYou: [] }
const RED = '#F48C8C'
const AMBER = '#F2A05A'

const FLOW_STEPS: ProgressStep[] = [
  { title: 'Discussion', state: 'done' },
  { title: 'Plan approved', state: 'done' },
  { title: 'Mockups round 2', state: 'active' },
  { title: 'Build', state: 'waiting' },
  { title: 'Review', state: 'waiting' },
]

const BLOCKED_STEPS: ProgressStep[] = [
  { title: 'Invoice rounding', state: 'done' },
  { title: 'Your call: round negative credits up or down', state: 'blocked' },
  { title: 'CSV export', state: 'waiting' },
]

const ALL_DONE_STEPS: ProgressStep[] = FLOW_STEPS.map(step => ({ ...step, state: 'done' }))

const NEEDS_YOU: NeedsYouSession[] = [
  { sessionName: 'api-server', kind: 'permission', sinceMs: NOW_MS - 6 * MINUTE_MS },
  { sessionName: 'homepage', kind: 'quiet', sinceMs: NOW_MS - 3 * MINUTE_MS },
]

function sessionEntry(overrides: Partial<SessionEntry> = {}): SessionEntry {
  return {
    sessionId: 'session-1',
    sessionName: 'claude-plugins',
    isBusy: true,
    task: 'Flow 7: CS and money after signing',
    steps: FLOW_STEPS,
    agents: [],
    heartbeatAtMs: NOW_MS,
    ...overrides,
  }
}

function runningAgent(id: string, agentType: string, startedAgoMs: number, description = 'Mockups, round 2'): RunningAgent {
  return { id, agentType, description, startedAtMs: NOW_MS - startedAgoMs }
}

function finishedAgent(id: string, outcome: FinishedAgent['outcome'], startedAgoMs: number, finishedAgoMs: number): FinishedAgent {
  return { ...runningAgent(id, 'coder', startedAgoMs, 'Build the form'), outcome, finishedAtMs: NOW_MS - finishedAgoMs }
}

function bandLines(band: Band | undefined): string[] {
  return band?.rows.map(rowText) ?? []
}

test('a working session shows the task row, then its agents on one shared time axis', () => {
  const entry = sessionEntry({
    agents: [
      runningAgent('agent-1', 'ui-designer', 24 * MINUTE_MS),
      runningAgent('agent-2', 'claude-code-guide', 48 * SECOND_MS, 'Meaning of used_percentage'),
    ],
    finishedAgents: [finishedAgent('agent-3', 'failed', 12 * MINUTE_MS, 6 * MINUTE_MS), finishedAgent('agent-4', 'completed', 18 * MINUTE_MS, 12 * MINUTE_MS)],
  })

  expect(bandLines(formatBand(entry, NOW_MS, WIDE, WORKING))).toEqual([
    `✻ Flow 7: CS and money after signing  ●━●─◉─○─○ 2/5  Mockups round 2${' '.repeat(45)}working`,
    '  ui-designer         24m  ━━━━━━━━━━━━━━━━━━━━━━━━  Mockups, round 2',
    '  claude-code-guide   48s  ·······················━  Meaning of used_percentage',
    '✗ coder                6m  ············━━━━━━······  failed: Build the form',
    '✓ coder                6m  ······━━━━━━············  Build the form',
  ])
})

test('the stations take the state colours and the done stretch of the line is green', () => {
  const [taskRow] = formatBand(sessionEntry(), NOW_MS, WIDE, WORKING)?.rows ?? []
  const colorOf = (text: string) => taskRow?.find(segment => segment.text === text)?.color

  expect(colorOf('●')).toBe('#8FD39A')
  expect(colorOf('━')).toBe('#8FD39A')
  expect(colorOf('◉')).toBe('#E8C56F')
  expect(taskRow?.find(segment => segment.text === '○')?.isDim).toBe(true)
})

test('each agent type keeps its colour, a second of the same type takes the lighter shade', () => {
  expect(agentColor('coder', 0)).toBe('#74CADA')
  expect(agentColor('ui-designer', 0)).toBe('#F0A6CA')
  expect(agentColor('ui-reviewer', 0)).toBe('#C8B8F8')
  expect(agentColor('code-reviewer', 0)).toBe('#D9C8A0')
  expect(agentColor('researcher', 0)).toBe('#7DD3C0')
  expect(agentColor('coder', 1)).toBe('#B2DBE6')
  expect(agentColor('coder', 2)).toBe('#74CADA')
})

test('an agent type outside the table takes a palette colour by the sum of its character codes', () => {
  const codeSum = Array.from('general').reduce((sum, character) => sum + (character.codePointAt(0) ?? 0), 0)
  const palette = ['#74CADA', '#F0A6CA', '#C8B8F8', '#D9C8A0', '#7DD3C0']

  expect(agentColor('general', 0)).toBe(palette[codeSum % 5])
})

test('a session whose turn is over says whose turn it is and for how long', () => {
  const statusOf = (overrides: Partial<SessionEntry>) => {
    const [taskRow] = formatBand(sessionEntry({ isBusy: false, ...overrides }), NOW_MS, WIDE, NOT_WORKING)?.rows ?? []
    return taskRow?.at(-1)
  }

  expect(statusOf({ lastTurn: { endedAtMs: NOW_MS - 4 * MINUTE_MS, isAnswered: true } })).toEqual({ text: 'Your turn 4m', color: AMBER, isBold: true })
  expect(statusOf({ lastTurn: { endedAtMs: NOW_MS - 20 * SECOND_MS, isAnswered: true } })?.text).toBe('Your turn')
  expect(statusOf({ lastTurn: { endedAtMs: NOW_MS - 4 * MINUTE_MS, isAnswered: false } })?.text).toBe('stopped 4m')
  expect(statusOf({ agents: [runningAgent('agent-1', 'coder', MINUTE_MS)] })?.text).toBe('working')
})

test('a blocked step is named in red with the word blocked', () => {
  const [taskRow] = formatBand(sessionEntry({ task: 'Open work batch 12', steps: BLOCKED_STEPS }), NOW_MS, WIDE, NOT_WORKING)?.rows ?? []
  const redTexts = taskRow?.filter(segment => segment.color === RED).map(segment => segment.text)

  expect(redTexts).toEqual(['■', 'blocked: Your call: round negative credits up or down'])
})

test('a session that needs nothing of him has no Needs you line', () => {
  expect(bandLines(formatBand(sessionEntry(), NOW_MS, WIDE, WORKING))).toHaveLength(1)
})

test('the Needs you line says who waits, for what and for how long, last in the band', () => {
  const band = formatBand(sessionEntry(), NOW_MS, WIDE, { isWorking: true, needsYou: NEEDS_YOU })
  const needsYouRow = band?.rows.at(-1) ?? []
  const colorOf = (text: string) => needsYouRow.find(segment => segment.text === text)?.color

  expect(bandLines(band).at(-1)).toBe('▲ Needs you  ■ api-server: permission 6m  ◌ homepage: gone quiet 3m')
  expect(colorOf('▲ Needs you')).toBe(RED)
  expect(colorOf('api-server')).toBe(RED)
  expect(colorOf('homepage')).toBe(AMBER)
})

test('the Needs you line names the blocked step, cut when it is long', () => {
  const needsYou: NeedsYouSession[] = [{ sessionName: 'stores', kind: 'blocked', stepTitle: 'Your call: round negative credits up or down' }]

  expect(bandLines(formatBand(sessionEntry(), NOW_MS, WIDE, { isWorking: true, needsYou })).at(-1)).toBe(
    '▲ Needs you  ■ stores: Your call: round negative credits up or…',
  )
})

test('the Needs you line is amber when every session in it has gone quiet', () => {
  const quietOnly: NeedsYouSession[] = [{ sessionName: 'homepage', kind: 'quiet' }]
  const needsYouRow = formatBand(sessionEntry(), NOW_MS, WIDE, { isWorking: true, needsYou: quietOnly })?.rows.at(-1)

  expect(needsYouRow?.[0]).toEqual({ text: '▲ Needs you', color: AMBER, isBold: true })
})

test('completed agents fold into one count when the rows run short, a failed one keeps its row', () => {
  const entry = sessionEntry({
    agents: [runningAgent('agent-1', 'coder', 5 * MINUTE_MS)],
    finishedAgents: [
      finishedAgent('agent-2', 'completed', 9 * MINUTE_MS, 6 * MINUTE_MS),
      finishedAgent('agent-3', 'completed', 8 * MINUTE_MS, 6 * MINUTE_MS),
      finishedAgent('agent-4', 'failed', 8 * MINUTE_MS, 6 * MINUTE_MS),
    ],
  })
  const agentLinesAt = (maxRows: number) => bandLines(formatBand(entry, NOW_MS, { widthColumns: 120, maxRows }, WORKING)).slice(1)

  expect(agentLinesAt(5)).toHaveLength(4)
  expect(agentLinesAt(4)).toEqual([expect.stringMatching(/^ {2}coder /), expect.stringMatching(/^✗ coder /), '✓ 2 done'])
  expect(agentLinesAt(3)).toEqual([expect.stringMatching(/^ {2}coder /), '  +1 more agent  ✓ 2 done'])
})

test('the band never takes more rows than the limit, keeping the task row and the Needs you line', () => {
  const agents = ['coder', 'coder', 'researcher', 'ui-designer'].map((agentType, index) =>
    runningAgent(`agent-${index}`, agentType, (index + 1) * MINUTE_MS),
  )
  const entry = sessionEntry({ agents })
  const linesAt = (maxRows: number) => bandLines(formatBand(entry, NOW_MS, { widthColumns: 120, maxRows }, { isWorking: true, needsYou: NEEDS_YOU }))

  for (const maxRows of [1, 2, 3, 4, 5, 6, 7]) expect(linesAt(maxRows).length).toBeLessThanOrEqual(maxRows)
  expect(linesAt(1)).toEqual([expect.stringMatching(/^✻ Flow 7/)])
  expect(linesAt(2)).toEqual([expect.stringMatching(/^✻ Flow 7/), expect.stringMatching(/^▲ Needs you/)])
  expect(linesAt(3)[1]).toBe('  4 agents')
  expect(linesAt(4).slice(1, 3)).toEqual([expect.stringMatching(/^ {2}coder /), '  +3 more agents'])
  expect(linesAt(6)).toHaveLength(6)
  expect(linesAt(6).slice(1, 5).every(line => !line.includes('more agent'))).toBe(true)
  expect(formatBand(entry, NOW_MS, { widthColumns: 120, maxRows: 0 }, WORKING)).toBeUndefined()
})

test('at narrow widths every row fits, the lane goes first, then the line of stations', () => {
  const entry = sessionEntry({ agents: [runningAgent('agent-1', 'ui-designer', 31 * MINUTE_MS)] })
  const band = (widthColumns: number) =>
    bandLines(formatBand(entry, NOW_MS, { widthColumns, maxRows: 4 }, { isWorking: true, needsYou: NEEDS_YOU }))

  for (const widthColumns of [10, 20, 30, 40, 60, 79, 80]) {
    for (const line of band(widthColumns)) expect(displayColumns(line)).toBeLessThanOrEqual(widthColumns)
  }
  expect(band(79)[1]).toBe('  ui-designer   31m  Mockups, round 2')
  expect(band(80)[1]).toContain('━━━')
  expect(band(30)[0]).toBe('✻ Flow 7: CS …  2/5  Mockups …')
  expect(band(60)[0]).toBe('✻ Flow 7: CS and m…  ●━●─◉─○─○ 2/5  Mockups round 2  working')
})

test('wide characters in the task count as two columns', () => {
  const entry = sessionEntry({ task: '請求書の書き出しを出荷する' })

  for (const line of bandLines(formatBand(entry, NOW_MS, { widthColumns: 20, maxRows: 2 }, WORKING))) {
    expect(displayColumns(line)).toBeLessThanOrEqual(20)
    expect(line).not.toContain('……')
  }
})

test('with no task open the band shows the Needs you line alone, or hides', () => {
  const noTask = sessionEntry({ task: undefined })

  for (const entry of [noTask, null]) {
    expect(formatBand(entry, NOW_MS, WIDE, WORKING)).toBeUndefined()
    expect(bandLines(formatBand(entry, NOW_MS, WIDE, { isWorking: true, needsYou: NEEDS_YOU }))).toEqual([expect.stringMatching(/^▲ Needs you/)])
  }
})

test('the band shows the finished task for a minute, then hides', () => {
  const finished = sessionEntry({ steps: ALL_DONE_STEPS, finishedAtMs: NOW_MS })

  expect(bandLines(formatBand(finished, NOW_MS + 30 * SECOND_MS, WIDE, NOT_WORKING))).toEqual([
    '✻ Flow 7: CS and money after signing  ●━●━●━●━● 5/5  ✓ Done',
  ])
  expect(formatBand(finished, NOW_MS + 61 * SECOND_MS, WIDE, NOT_WORKING)).toBeUndefined()
})
