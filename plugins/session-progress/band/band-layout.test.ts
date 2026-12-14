import { expect, test } from 'claude-code/testing'

import { agentColor, formatBand, rowText, type Band, type BandSize } from './band-layout'
import type { NeedsYouSession } from './needs-you'
import { displayColumns, type ProgressStep, type RunningAgent, type SessionEntry } from '../progress/progress-model'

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
  { sessionName: 'stores-open-work', kind: 'blocked' },
  { sessionName: 'homepage', kind: 'quiet' },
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

function bandLines(band: Band | undefined): string[] {
  return band?.rows.map(rowText) ?? []
}

test('a working session shows the task row, then one row per agent with its last-hour lane', () => {
  const entry = sessionEntry({
    agents: [
      runningAgent('agent-1', 'ui-designer', 31 * MINUTE_MS),
      runningAgent('agent-2', 'claude-code-guide', 48 * SECOND_MS, 'Meaning of used_percentage'),
    ],
  })

  expect(bandLines(formatBand(entry, NOW_MS, WIDE, WORKING))).toEqual([
    '✻ Flow 7: CS and money after signing  ●━●─◉─○─○ 2/5  🔨 Mockups round 2',
    '  ui-designer       31m    ┊┈┈┈┈┈┈┈┈┈┈┈┈┈┈▆▆▆▆▆▆▆▆▆▆▆▆▆▆▆▆┊ now  Mockups, round 2',
    '  claude-code-guide 48s    ┊┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈▆┊ now  Meaning of used_percentage',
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

test('an idle session draws dim with no agent rows, and its blocked step stays red', () => {
  const entry = sessionEntry({ isBusy: false, task: 'Open work batch 12', steps: BLOCKED_STEPS })
  const band = formatBand(entry, NOW_MS, WIDE, NOT_WORKING)
  const [taskRow] = band?.rows ?? []
  const redSegments = taskRow?.filter(segment => segment.color === RED).map(segment => segment.text) ?? []
  const otherSegments = taskRow?.filter(segment => segment.color !== RED && segment.text.trim() !== '') ?? []

  expect(bandLines(band)).toEqual(['✻ Open work batch 12  ●─■─○ 1/3  ⛔ Your call: round negative credits up or down idle'])
  expect(redSegments).toEqual(['■', '  ⛔ ', 'Your call: round negative credits up or down'])
  expect(otherSegments.every(segment => segment.isDim)).toBe(true)
})

test('a session that needs nothing of him has no Needs you line', () => {
  expect(bandLines(formatBand(sessionEntry(), NOW_MS, WIDE, WORKING))).toHaveLength(1)
})

test('the Needs you line names each other session in its alarm colour, last in the band', () => {
  const band = formatBand(sessionEntry(), NOW_MS, WIDE, { isWorking: true, needsYou: NEEDS_YOU })
  const needsYouRow = band?.rows.at(-1) ?? []
  const colorOf = (text: string) => needsYouRow.find(segment => segment.text === text)?.color

  expect(bandLines(band).at(-1)).toBe('▲ Needs you  ■ stores-open-work blocked  ◌ homepage gone quiet')
  expect(colorOf('▲ Needs you')).toBe(RED)
  expect(colorOf('stores-open-work')).toBe(RED)
  expect(colorOf('homepage')).toBe(AMBER)
})

test('the Needs you line is amber when every session in it has gone quiet', () => {
  const quietOnly: NeedsYouSession[] = [{ sessionName: 'homepage', kind: 'quiet' }]
  const needsYouRow = formatBand(sessionEntry(), NOW_MS, WIDE, { isWorking: true, needsYou: quietOnly })?.rows.at(-1)

  expect(needsYouRow?.[0]).toEqual({ text: '▲ Needs you', color: AMBER, isBold: true })
})

test('the Needs you line keeps its colours while the band is idle', () => {
  const entry = sessionEntry({ isBusy: false })
  const band = formatBand(entry, NOW_MS, WIDE, { isWorking: false, needsYou: NEEDS_YOU })

  expect(band?.rows.at(-1)?.[0]?.isDim).toBeUndefined()
  expect(band?.rows[0]?.[1]?.isDim).toBe(true)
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
  expect(linesAt(3)[1]).toBe('  +4 more agents')
  expect(linesAt(4).slice(1, 3)).toEqual([expect.stringMatching(/^ {2}coder /), '  +3 more agents'])
  expect(linesAt(6)).toHaveLength(6)
  expect(linesAt(6).slice(1, 5).every(line => !line.includes('more agents'))).toBe(true)
  expect(formatBand(entry, NOW_MS, { widthColumns: 120, maxRows: 0 }, WORKING)).toBeUndefined()
})

test('at narrow widths every row fits, the lane goes first, then the line of stations', () => {
  const entry = sessionEntry({ agents: [runningAgent('agent-1', 'ui-designer', 31 * MINUTE_MS)] })
  const band = (widthColumns: number) =>
    bandLines(formatBand(entry, NOW_MS, { widthColumns, maxRows: 4 }, { isWorking: true, needsYou: NEEDS_YOU }))

  for (const widthColumns of [10, 20, 30, 40, 60, 79, 80]) {
    for (const line of band(widthColumns)) expect(displayColumns(line)).toBeLessThanOrEqual(widthColumns)
  }
  expect(band(79)[1]).toBe('  ui-designer 31m    Mockups, round 2')
  expect(band(80)[1]).toContain('┊ now')
  expect(band(30)[0]).toBe('✻ Flow 7: CS …  2/5  🔨 Mocku…')
  expect(band(60)[0]).toBe('✻ Flow 7: CS and money a…  ●━●─◉─○─○ 2/5  🔨 Mockups round 2')
})

test('wide characters in the task count as two columns', () => {
  const entry = sessionEntry({ task: '請求書の書き出しを出荷する' })

  for (const line of bandLines(formatBand(entry, NOW_MS, { widthColumns: 20, maxRows: 2 }, WORKING))) {
    expect(displayColumns(line)).toBeLessThanOrEqual(20)
  }
})

test('the band hides with no task open', () => {
  expect(formatBand(sessionEntry({ task: undefined }), NOW_MS, WIDE, WORKING)).toBeUndefined()
})

test('the band shows the finished task for a minute, then hides', () => {
  const finished = sessionEntry({ steps: ALL_DONE_STEPS, finishedAtMs: NOW_MS })

  expect(bandLines(formatBand(finished, NOW_MS + 30 * SECOND_MS, WIDE, NOT_WORKING))).toEqual([
    '✻ Flow 7: CS and money after signing  ●━●━●━●━● 5/5  ✅ Done',
  ])
  expect(formatBand(finished, NOW_MS + 61 * SECOND_MS, WIDE, NOT_WORKING)).toBeUndefined()
})
