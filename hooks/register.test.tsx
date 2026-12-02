import { expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { On } from 'claude-code'

const SESSION_ID = 'session-1'
const PROGRESS_FILE = `/home/tester/.claude/session-progress/${SESSION_ID}.json`
const PROGRESS_TOOL = 'mcp__session-progress__progress'
const ENGINE = { plugin: 'engine', tier: 'core' } as const

const BAND = {
  plugin: 'session-progress',
  component: 'AbovePrompt',
  surface: 'terminal',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: false,
    maxRows: 4,
    bodyColumns: 120,
    scroll: { offset: 0, bodyRows: 4 },
    view: {},
  },
} as const

const SHIP_UPDATE = {
  task: 'Ship the invoice export',
  steps: [
    { title: 'Write the query', state: 'done' },
    { title: 'Review the query', state: 'review' },
  ],
}

function answerEngine(on: On): Map<string, string> {
  const files = new Map<string, string>()

  mock.clock(on, { now: 1_800_000_000_000 })
  mock.env(on, { HOME: '/home/tester' })

  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.id', () => ({ value: SESSION_ID }))
  on('session.cwd', () => ({ value: '/work/acme' }))

  on('tool.register', () => ({ value: { tool: PROGRESS_TOOL } }))
  on('command.register', () => ({ value: { command: 'progress' } }))
  on('ui.panes', () => ({ value: [] }))

  on('fs.write', (_, e) => {
    files.set(e.path, e.text)
    return { value: undefined }
  })
  on('process.run', (_, e) => {
    const [command, , path] = e.argv
    if (command === 'rm' && path !== undefined) files.delete(path)
    return { value: { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })

  return files
}

async function startSession($: Engine): Promise<void> {
  await $.session.start({ cwd: '/work/acme', surface: 'terminal', isInteractive: true })
}

async function bandText($: Engine): Promise<string | undefined> {
  const band = await $.ui.mount(BAND)
  const shownText = (await band.find({ type: 'Text' }))?.text
  await band.unmount()

  return shownText
}

test('a progress call shows the task in the band', async ($, on) => {
  answerEngine(on)
  await startSession($)

  const answer = await $.tool.call({ tool: PROGRESS_TOOL, ...SHIP_UPDATE })

  expect(answer.result).toBe('Shown: Ship the invoice export, 2 steps.')
  expect(await bandText($)).toMatch(/Ship the invoice export {2}1\/2 {2}🔍 Review the query/)
})

test('a subagent progress call is refused and leaves the band as it was', async ($, on) => {
  answerEngine(on)
  await startSession($)
  await $.tool.call({ tool: PROGRESS_TOOL, ...SHIP_UPDATE })

  const answer = await $.tool.call({ tool: PROGRESS_TOOL, task: 'Hijack', steps: [], agentId: 'agent-7' })

  expect(answer.isError).toBe(true)
  expect(answer.text).toMatch(/main session/)
  expect(await bandText($)).toMatch(/Ship the invoice export/)
})

test('a spawned agent is listed until it reports back', async ($, on) => {
  const files = answerEngine(on)
  on('agent.spawn', () => ({ model: 'sonnet', agentId: 'agent-7' }))
  on('agent.report', (_, e) => ({ text: e.text }))
  await startSession($)

  await $.agent.spawn({
    tool_use_id: 'call-1',
    prompt: 'Review the diff',
    description: 'review the diff',
    subagentType: 'code-reviewer',
    provider: ENGINE,
    parentModel: 'opus',
    background: false,
    fork: false,
  })
  expect(JSON.parse(files.get(PROGRESS_FILE) ?? '{}').agents).toEqual([
    expect.objectContaining({ id: 'agent-7', agentType: 'code-reviewer' }),
  ])

  await $.agent.report({ agentId: 'agent-7', subagentType: 'code-reviewer', provider: ENGINE, status: 'completed', text: 'ok' })
  expect(JSON.parse(files.get(PROGRESS_FILE) ?? '{}').agents).toEqual([])
})

test('the band keeps the task across a reload', async ($, on) => {
  answerEngine(on)
  await startSession($)
  await $.tool.call({ tool: PROGRESS_TOOL, ...SHIP_UPDATE })

  await startSession($)

  expect(await bandText($)).toMatch(/Ship the invoice export/)
})

test('ending the session removes its progress file', async ($, on) => {
  const files = answerEngine(on)
  on('session.end', (_, e) => ({ sessionId: e.sessionId }))
  await startSession($)
  expect(files.has(PROGRESS_FILE)).toBe(true)

  await $.session.end({ reason: 'prompt_input_exit', sessionId: SESSION_ID, resume: { id: SESSION_ID } })

  expect(files.has(PROGRESS_FILE)).toBe(false)
})
