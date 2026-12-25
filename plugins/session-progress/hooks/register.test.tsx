import { expect, mock, test } from 'claude-code/testing'
import type { Engine, MockClock } from 'claude-code/testing'
import type { On, PromptComposeInput, PromptOrigin } from 'claude-code'

const START_MS = 1_800_000_000_000
const SESSION_STARTED_AT_MS = START_MS - 174 * 60_000
const HEARTBEAT_MS = 30_000
const SESSION_ID = 'session-1'
const NEXT_SESSION_ID = 'session-2'
const PROGRESS_FOLDER = '/home/tester/.claude/session-progress'
const PROGRESS_FILE = `${PROGRESS_FOLDER}/${SESSION_ID}.json`
const NEXT_PROGRESS_FILE = `${PROGRESS_FOLDER}/${NEXT_SESSION_ID}.json`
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

// On Windows the engine hands fs handlers native paths such as D:\config\claude\x.json; keys stay POSIX so the tests read the same everywhere.
function posixKey(nativePath: string): string {
  return nativePath.replace(/^[A-Za-z]:/, '').replaceAll('\\', '/')
}

type AnsweredEngine = {
  files: Map<string, string>
  clock: MockClock
  terminal: { windowName: string; cwd: string }
  lockedFiles: Set<string>
  toolDescriptions: string[]
  session: { id: string }
  holdNextWrite: () => () => void
  holdNextSessionId: () => () => void
  holdNextSessionIdLookup: () => () => void
}

type OneShotGate = { holdNext: () => () => void; pass: () => Promise<void> }

function oneShotGate(): OneShotGate {
  let heldUntil: Promise<void> | undefined

  const holdNext = () => {
    let release = () => {}
    heldUntil = new Promise(resolve => (release = resolve))
    return release
  }
  const pass = async () => {
    const holdToWaitFor = heldUntil
    heldUntil = undefined
    await holdToWaitFor
  }

  return { holdNext, pass }
}

function collectDebugLines(on: On): string[] {
  const debugLines: string[] = []
  on('ui.log', (_, e) => {
    debugLines.push(`${e.to}: ${e.text}`)
    return { value: undefined }
  })

  return debugLines
}

function answerEngine(on: On, environment: Record<string, string> = {}): AnsweredEngine {
  const files = new Map<string, string>()
  const terminal = { windowName: 'orders', cwd: '/work/orders' }
  const lockedFiles = new Set<string>()
  const toolDescriptions: string[] = []
  const session = { id: SESSION_ID }
  const writeGate = oneShotGate()
  const sessionIdGate = oneShotGate()
  const sessionIdLookupGate = oneShotGate()

  const clock = mock.clock(on, { now: START_MS })
  mock.env(on, { HOME: '/home/tester', ...environment })

  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.id', async () => {
    await sessionIdLookupGate.pass()
    const answeredId = session.id
    await sessionIdGate.pass()
    return { value: answeredId }
  })
  on('session.cwd', () => ({ value: terminal.cwd }))
  on('session.info', () => ({ value: { transcriptPath: '' } }))
  on('session.usage', () => ({ value: { startedAt: SESSION_STARTED_AT_MS, context: { window: 200_000 }, rateLimits: [] } }))

  on('tool.register', (_, e) => {
    toolDescriptions.push(e.description)
    return { value: { tool: PROGRESS_TOOL } }
  })
  on('command.register', () => ({ value: { command: 'progress' } }))
  on('prompt.compose', () => ({ sections: [{ id: 'intro', text: 'You are a coding agent.', scope: 'shared' }] }))

  on('fs.list', () => ({
    value: [...files.keys()].map(path => ({ name: path.slice(PROGRESS_FOLDER.length + 1), kind: 'file', size: 0, mtimeMs: START_MS, isLink: false })),
  }))
  on('fs.read', (_, e) => ({ value: files.get(posixKey(e.path)) ?? '' }))
  on('fs.write', async (_, e) => {
    await writeGate.pass()
    files.set(posixKey(e.path), e.text)
    return { value: undefined }
  })
  on('fs.rename', (_, e) => {
    const text = files.get(posixKey(e.from))
    if (text === undefined) return { deny: `rename ${e.from} failed: ENOENT` }
    if (lockedFiles.has(posixKey(e.to))) return { deny: `rename ${e.to} failed: EBUSY` }

    files.set(posixKey(e.to), text)
    files.delete(posixKey(e.from))
    return { value: undefined }
  })
  on('fs.remove', (_, e) => {
    const key = posixKey(e.path)
    if (lockedFiles.has(key)) return { deny: `remove ${e.path} failed: EBUSY` }
    if (!files.delete(key)) return { deny: `remove ${e.path} failed: ENOENT` }

    return { value: undefined }
  })
  on('process.run', (_, e) => {
    const [command] = e.argv
    const stdout = command === 'tmux' ? `${terminal.windowName}\tmain:1` : ''
    return { value: { exitCode: 0, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })

  return {
    files,
    clock,
    terminal,
    lockedFiles,
    toolDescriptions,
    session,
    holdNextWrite: writeGate.holdNext,
    holdNextSessionId: sessionIdGate.holdNext,
    holdNextSessionIdLookup: sessionIdLookupGate.holdNext,
  }
}

function storedEntry(files: Map<string, string>, path = PROGRESS_FILE): Record<string, unknown> | undefined {
  const text = files.get(path)

  return text === undefined ? undefined : JSON.parse(text)
}

async function startSession($: Engine): Promise<void> {
  await $.session.start({ cwd: '/work/orders', surface: 'terminal', isInteractive: true })
}

async function bandRows($: Engine, props: { isWorking?: boolean; maxRows?: number } = {}): Promise<string[]> {
  const band = await $.ui.mount({ ...BAND, props: { ...BAND.props, ...props } })
  const rowTexts = (await band.findAll({ type: 'Text' }))
    .filter(element => element.props.wrap === 'truncate-end')
    .map(element => element.text)
  await band.unmount()

  return rowTexts
}

async function bandText($: Engine, props: { isWorking?: boolean } = {}): Promise<string | undefined> {
  return (await bandRows($, props))[0]
}

test('a progress call shows the task in the band', async ($, on) => {
  answerEngine(on)
  await startSession($)

  const answer = await $.tool.call({ tool: PROGRESS_TOOL, ...SHIP_UPDATE })

  expect(answer.result).toBe('Shown: Ship the invoice export, 2 steps.')
  expect(await bandText($)).toMatch(/Ship the invoice export {2}●─◇ 1\/2 {2}in review: Review the query/)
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
  const { files } = answerEngine(on)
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
  expect(JSON.parse(files.get(PROGRESS_FILE) ?? '{}')).toMatchObject({ agents: [], finishedAgents: [{ id: 'agent-7', outcome: 'completed' }] })
})

test('the heartbeat restarts 30 s after a second session.start', async ($, on) => {
  const { files, clock } = answerEngine(on)
  await startSession($)
  await clock.advance(10_000)

  await startSession($)
  await clock.advance(HEARTBEAT_MS - 5_000)
  expect(storedEntry(files)?.heartbeatAtMs).toBe(START_MS + 10_000)

  await clock.advance(5_000)
  expect(storedEntry(files)?.heartbeatAtMs).toBe(START_MS + 10_000 + HEARTBEAT_MS)
})

test('the heartbeat picks up a renamed tmux window', async ($, on) => {
  const { files, clock, terminal } = answerEngine(on, { TMUX: '/tmp/tmux-501/default', TMUX_PANE: '%1' })
  await startSession($)
  expect(storedEntry(files)?.sessionName).toBe('orders')

  terminal.windowName = 'invoices'
  await clock.advance(HEARTBEAT_MS)

  expect(storedEntry(files)?.sessionName).toBe('invoices')
})

test('the entry records the REX_BLOCK terminal block the session runs in', async ($, on) => {
  const { files } = answerEngine(on, { REX_BLOCK: 'block:01a2' })
  await startSession($)

  expect(storedEntry(files)?.rexBlock).toBe('block:01a2')
})

test('a session without REX_BLOCK has no terminal block', async ($, on) => {
  const { files } = answerEngine(on)
  await startSession($)

  expect(storedEntry(files)).not.toHaveProperty('rexBlock')
})

test('a subagent is not offered the progress tool', async ($, on) => {
  answerEngine(on)
  on('tool.offer', () => ({ isOffered: true }))
  await startSession($)

  const offerTo = (agent: { agentId?: string; subagentType?: string }) =>
    $.tool.offer({ tool: PROGRESS_TOOL, provider: ENGINE, for: 'list', ...agent })

  expect((await offerTo({ agentId: 'agent-7', subagentType: 'code-reviewer' })).isOffered).toBe(false)
  expect((await offerTo({})).isOffered).toBe(true)
})

test('the band says idle once no turn runs, and stopped after an interrupted one', async ($, on) => {
  const { files, clock } = answerEngine(on)
  on('turn.complete', (_, e) => ({ text: e.answer }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  await startSession($)
  await $.tool.call({ tool: PROGRESS_TOOL, ...SHIP_UPDATE })
  expect(await bandText($, { isWorking: true })).toMatch(/working {2}open 2h54m$/)

  await $.turn.complete({ reason: 'answer', answer: 'Done.', durationMs: 1, isAborted: false, turnId: 'turn-1' })
  await clock.advance(2 * 60_000)
  expect(await bandText($)).toMatch(/idle 2m {2}open 2h56m$/)

  await $.turn.complete({ reason: 'aborted', answer: '', durationMs: 1, isAborted: true, turnId: 'turn-2' })
  expect(await bandText($)).toMatch(/stopped {2}open 2h56m$/)
  await clock.advance(HEARTBEAT_MS)
  expect(storedEntry(files)?.lastTurn).toEqual(expect.objectContaining({ isAnswered: false }))

  await $.turn.start({ text: 'go on', turnId: 'turn-3' })
  await clock.advance(HEARTBEAT_MS)
  expect(storedEntry(files)?.lastTurn).toBeUndefined()
})

async function submitPrompt($: Engine, origin: PromptOrigin): Promise<void> {
  await $.prompt.submit({ text: 'the second one', origin, wait: false })
}

test('a session without steps can say what it needs, and the band shows it until the user answers', async ($, on) => {
  const { files } = answerEngine(on)
  on('prompt.submit', (_, e) => ({ text: e.text }))
  await startSession($)

  const answer = await $.tool.call({ tool: PROGRESS_TOOL, needsYou: 'pick a mockup' })
  expect(answer.result).toBe('Needs you: pick a mockup.')
  expect(storedEntry(files)?.needsYou).toEqual({ ask: 'pick a mockup', sinceMs: START_MS })
  expect(await bandText($)).toMatch(/^✻ No task yet .*needs you {2}open/)

  await submitPrompt($, { kind: 'composer' })
  expect(storedEntry(files)?.needsYou).toBeUndefined()
  expect(await bandText($)).toMatch(/idle {2}open/)
})

test('a prompt that is not from the user leaves the request open', async ($, on) => {
  const { files } = answerEngine(on)
  on('prompt.submit', (_, e) => ({ text: e.text }))
  await startSession($)
  await $.tool.call({ tool: PROGRESS_TOOL, needsYou: 'pick a mockup' })

  await submitPrompt($, { kind: 'task-notification' })

  expect(storedEntry(files)?.needsYou).toBeDefined()
})

test('a prompt that waits on the user is saved with its start, and an open dialog is not', async ($, on) => {
  const { files, clock } = answerEngine(on)
  on('session.state', (_, e) => ({ status: e.status }))
  await startSession($)

  await $.session.state({ status: 'waiting', waitingFor: 'permission prompt' })
  await clock.advance(HEARTBEAT_MS)
  expect(storedEntry(files)?.waitingOn).toEqual({ kind: 'permission', sinceMs: START_MS })

  await $.session.state({ status: 'busy' })
  expect(storedEntry(files)?.waitingOn).toBeUndefined()

  await $.session.state({ status: 'waiting', waitingFor: 'dialog open' })
  expect(storedEntry(files)?.waitingOn).toBeUndefined()
})

test('a prompt answered while the plugin reloads no longer counts as waiting', async ($, on) => {
  const { files } = answerEngine(on)
  on('session.state', (_, e) => ({ status: e.status }))
  await startSession($)
  await $.session.state({ status: 'waiting', waitingFor: 'input needed' })
  expect(storedEntry(files)?.waitingOn).toBeDefined()

  await startSession($)

  expect(storedEntry(files)?.waitingOn).toBeUndefined()
})

test('a later save never lands before an earlier one', async ($, on) => {
  const { files, clock, holdNextWrite } = answerEngine(on)
  await startSession($)

  const releaseFirstWrite = holdNextWrite()
  const firstCall = $.tool.call({ tool: PROGRESS_TOOL, ...SHIP_UPDATE })
  await clock.settle()
  const secondCall = $.tool.call({ tool: PROGRESS_TOOL, ...SHIP_UPDATE, task: 'Ship the invoice import' })
  await clock.settle()

  releaseFirstWrite()
  await Promise.all([firstCall, secondCall])

  expect(storedEntry(files)?.task).toBe('Ship the invoice import')
})

test('session start deletes a crashed session file and keeps its own and a fresh one', async ($, on) => {
  const { files, clock } = answerEngine(on)
  const crashedFile = `${PROGRESS_FOLDER}/crashed.json`
  files.set(crashedFile, JSON.stringify({ sessionId: 'crashed', heartbeatAtMs: START_MS - 11 * 60_000 }))
  files.set(NEXT_PROGRESS_FILE, JSON.stringify({ sessionId: NEXT_SESSION_ID, heartbeatAtMs: START_MS }))

  await startSession($)
  await clock.advance(1)

  expect(files.has(crashedFile)).toBe(false)
  expect(files.has(NEXT_PROGRESS_FILE)).toBe(true)
  expect(files.has(PROGRESS_FILE)).toBe(true)
})

test('the progress file lands in CLAUDE_CONFIG_DIR when that is set', async ($, on) => {
  const { files } = answerEngine(on, { CLAUDE_CONFIG_DIR: '/config/claude' })
  await startSession($)

  expect([...files.keys()]).toEqual(['/config/claude/session-progress/session-1.json'])
})

test('the progress tool tells the model when to call it and what to send', async ($, on) => {
  const { toolDescriptions } = answerEngine(on)

  await startSession($)

  expect(toolDescriptions).toEqual([
    "Shows this session's task and its steps to the user. Call it once the plan of a task with steps forms, then each time a step changes state, and send the task and the whole list of steps each time. Before a turn ends on a question or an action that only the user can take, send needsYou as well, with what you need from them in a few words, such as \"pick a mockup\"; a session without steps sends it alone.",
  ])
})

async function composeFor($: Engine, offeredTools: string[], request: Partial<PromptComposeInput> = {}) {
  return $.prompt.compose({
    model: 'claude-test',
    promptModel: 'claude-test',
    surfaces: ['terminal'],
    tools: offeredTools,
    outputStyle: null,
    traits: [],
    ...request,
  })
}

async function composedSectionIds($: Engine, offeredTools: string[]): Promise<string[]> {
  const { sections } = await composeFor($, offeredTools)

  return sections.map(section => section.id)
}

async function progressSectionText($: Engine, offeredTools: string[]): Promise<string | undefined> {
  const { sections } = await composeFor($, offeredTools)

  return sections.find(section => section.id === 'session-progress:progress')?.text
}

test('a session that reaches tools from scripts is told to call the progress tool from a script', async ($, on) => {
  answerEngine(on)

  const sectionText = await progressSectionText($, ['REPL', 'Poll'])

  expect(sectionText).toContain(`await tools["${PROGRESS_TOOL}"]({ task, steps })`)
  expect(sectionText).toContain('each time a step changes state')
  expect(sectionText).toContain('state is one of waiting, active, review, fixing, done, blocked')
})

test('a session offered both scripts and the progress tool is told the script form', async ($, on) => {
  answerEngine(on)

  expect(await progressSectionText($, ['REPL', PROGRESS_TOOL])).toContain('from a script')
})

const REQUESTS_WITHOUT_A_BAND: Record<string, Partial<PromptComposeInput>> = {
  "a teammate's prompt": { traits: ['teammate'] },
  'a run that draws nowhere, such as claude -p,': { surfaces: [], traits: ['print'] },
}

for (const [requestName, request] of Object.entries(REQUESTS_WITHOUT_A_BAND)) {
  test(`${requestName} gets no progress section`, async ($, on) => {
    answerEngine(on)

    const { sections } = await composeFor($, ['REPL'], request)

    expect(sections.map(section => section.id)).toEqual(['intro'])
  })
}

test('a session offered the progress tool directly is told to call it by name', async ($, on) => {
  answerEngine(on)

  const sectionText = await progressSectionText($, ['Bash', PROGRESS_TOOL])

  expect(sectionText).toContain(`the \`${PROGRESS_TOOL}\` tool`)
})

test('the progress prompt asks for each step change as it happens, not saved for later', async ($, on) => {
  answerEngine(on)

  const sectionText = await progressSectionText($, ['REPL'])

  expect(sectionText).toContain('Send each change as it happens, in the script or reply that finishes the step')
  expect(sectionText).toContain('several step changes are never saved for one later call')
  expect(sectionText).toContain('send the whole list again after a compaction')
})

test('the progress prompt keeps blocked for a step that waits on the user', async ($, on) => {
  answerEngine(on)

  const sectionText = await progressSectionText($, ['Bash', PROGRESS_TOOL])

  expect(sectionText).toContain("Mark a step blocked only while it waits on the user's answer or action;")
  expect(sectionText).toContain('a step that waits on other work, such as a merge, an agent or a test run, stays waiting')
})

test('the progress section comes after the engine sections and only when the tool can be reached', async ($, on) => {
  answerEngine(on)

  expect(await composedSectionIds($, ['REPL'])).toEqual(['intro', 'session-progress:progress'])
  expect(await composedSectionIds($, ['Bash'])).toEqual(['intro'])
})

test('a session in a Windows folder is named after that folder', async ($, on) => {
  const { files, terminal } = answerEngine(on)
  terminal.cwd = 'C:\\work\\orders'

  await startSession($)

  expect(storedEntry(files)?.sessionName).toBe('orders')
})

test('a gone session file that cannot be deleted is logged with the session id', async ($, on) => {
  const { files, clock, lockedFiles } = answerEngine(on)
  const crashedFile = `${PROGRESS_FOLDER}/crashed.json`
  const debugLines = collectDebugLines(on)
  files.set(crashedFile, JSON.stringify({ sessionId: 'crashed', heartbeatAtMs: START_MS - 11 * 60_000 }))
  lockedFiles.add(crashedFile)

  await startSession($)
  await clock.advance(1)

  expect(debugLines).toEqual([
    expect.stringMatching(/^debug: session-progress could not delete the files of gone sessions for session session-1: .*crashed\.json failed: EBUSY$/),
  ])
  expect(files.has(crashedFile)).toBe(true)
})

test('a heartbeat that cannot be saved is logged with the session id', async ($, on) => {
  const { clock, lockedFiles } = answerEngine(on)
  const debugLines = collectDebugLines(on)
  await startSession($)
  lockedFiles.add(PROGRESS_FILE)

  await clock.advance(HEARTBEAT_MS)

  expect(debugLines).toEqual([
    expect.stringMatching(/^debug: session-progress could not save the heartbeat for session session-1: .*session-1\.json failed: EBUSY$/),
  ])
})

test('ending the session removes its progress file', async ($, on) => {
  const { files } = answerEngine(on)
  on('session.end', (_, e) => ({ sessionId: e.sessionId }))
  await startSession($)
  expect(files.has(PROGRESS_FILE)).toBe(true)

  await $.session.end({ reason: 'prompt_input_exit', sessionId: SESSION_ID, resume: { id: SESSION_ID } })

  expect(files.has(PROGRESS_FILE)).toBe(false)
})

test('nothing writes the file again after the session exits', async ($, on) => {
  const { files, clock } = answerEngine(on)
  on('session.end', (_, e) => ({ sessionId: e.sessionId }))
  on('agent.report', (_, e) => ({ text: e.text }))
  await startSession($)

  await $.session.end({ reason: 'prompt_input_exit', sessionId: SESSION_ID, resume: { id: SESSION_ID } })
  await $.agent.report({ agentId: 'agent-7', subagentType: 'code-reviewer', provider: ENGINE, status: 'completed', text: 'ok' })
  await clock.advance(HEARTBEAT_MS)

  expect(files.has(PROGRESS_FILE)).toBe(false)
})

for (const reason of ['clear', 'resume'] as const) {
  test(`a ${reason} saves the next conversation at once and keeps its heartbeat`, async ($, on) => {
    const { files, clock, session } = answerEngine(on)
    on('session.end', (_, e) => {
      session.id = NEXT_SESSION_ID
      return { sessionId: e.sessionId }
    })
    await startSession($)
    await $.tool.call({ tool: PROGRESS_TOOL, ...SHIP_UPDATE })

    await $.session.end({ reason, sessionId: SESSION_ID, resume: { id: SESSION_ID } })
    expect(files.has(PROGRESS_FILE)).toBe(false)
    expect(storedEntry(files, NEXT_PROGRESS_FILE)).toMatchObject({ sessionId: NEXT_SESSION_ID, steps: [] })
    expect(storedEntry(files, NEXT_PROGRESS_FILE)?.task).toBeUndefined()
    expect(await bandText($)).toMatch(/^✻ No task yet/)

    await clock.advance(HEARTBEAT_MS)
    expect(files.has(PROGRESS_FILE)).toBe(false)
    expect(storedEntry(files, NEXT_PROGRESS_FILE)?.heartbeatAtMs).toBe(START_MS + HEARTBEAT_MS)
  })
}

test('a heartbeat in flight across a clear does not carry the old task into the next conversation', async ($, on) => {
  const { files, clock, session, holdNextSessionId } = answerEngine(on)
  on('session.end', (_, e) => ({ sessionId: e.sessionId }))
  await startSession($)
  await $.tool.call({ tool: PROGRESS_TOOL, ...SHIP_UPDATE })

  const releaseOldSessionId = holdNextSessionId()
  await clock.advance(HEARTBEAT_MS)
  await $.session.end({ reason: 'clear', sessionId: SESSION_ID, resume: { id: SESSION_ID } })
  session.id = NEXT_SESSION_ID
  releaseOldSessionId()
  await clock.advance(HEARTBEAT_MS)

  expect(files.has(PROGRESS_FILE)).toBe(false)
  expect(storedEntry(files, NEXT_PROGRESS_FILE)?.task).toBeUndefined()
})

test('a heartbeat whose session id answer arrives after a clear saves no old task under the new id', async ($, on) => {
  const { files, clock, session, holdNextSessionIdLookup } = answerEngine(on)
  on('session.end', (_, e) => ({ sessionId: e.sessionId }))
  await startSession($)
  await $.tool.call({ tool: PROGRESS_TOOL, ...SHIP_UPDATE })

  const releaseSessionIdLookup = holdNextSessionIdLookup()
  await clock.advance(HEARTBEAT_MS)
  await $.session.end({ reason: 'clear', sessionId: SESSION_ID, resume: { id: SESSION_ID } })
  session.id = NEXT_SESSION_ID
  releaseSessionIdLookup()
  await clock.settle()

  expect(storedEntry(files, NEXT_PROGRESS_FILE)).toMatchObject({ sessionId: NEXT_SESSION_ID, steps: [] })
  expect(storedEntry(files, NEXT_PROGRESS_FILE)?.task).toBeUndefined()
})

test('the band sits on a tinted background of its own', async ($, on) => {
  answerEngine(on)
  await startSession($)
  await $.tool.call({ tool: PROGRESS_TOOL, ...SHIP_UPDATE })

  const band = await $.ui.mount(BAND)
  const panel = await band.find({ type: 'Box' })
  await band.unmount()

  expect(panel?.props.backgroundColor).toBe('#282C37')
})

test('a blank row sits above the band unless the slot has room for one row only', async ($, on) => {
  answerEngine(on)
  await startSession($)
  await $.tool.call({ tool: PROGRESS_TOOL, ...SHIP_UPDATE })

  const gapRowsAt = async (maxRows: number) => {
    const band = await $.ui.mount({ ...BAND, props: { ...BAND.props, maxRows } })
    const panel = await band.find({ type: 'Box' })
    await band.unmount()

    return panel?.props.marginTop
  }

  expect(await gapRowsAt(4)).toBe(1)
  expect(await gapRowsAt(1)).toBe(0)
  expect(await bandRows($, { maxRows: 1 })).toHaveLength(1)
})

test('another session with a blocked step shows in the Needs you line, read every 10 seconds', async ($, on) => {
  const { files, clock } = answerEngine(on)
  await startSession($)
  await $.tool.call({ tool: PROGRESS_TOOL, ...SHIP_UPDATE })
  await clock.settle()
  expect(await bandRows($)).toHaveLength(1)

  const blockedSteps = [{ title: 'Your call on rounding', state: 'blocked' }]
  const otherEntry = { sessionId: 'other', sessionName: 'stores-open-work', isBusy: false, task: 'Batch 12', steps: blockedSteps, agents: [] }
  files.set(`${PROGRESS_FOLDER}/other.json`, JSON.stringify({ ...otherEntry, heartbeatAtMs: START_MS }))
  await clock.advance(9_000)
  expect(await bandRows($)).toHaveLength(1)

  await clock.advance(1_000)
  expect((await bandRows($)).at(-1)).toBe('▲ Needs you  ■ stores-open-work: Your call on rounding')
})

test('its own blocked step never puts its session in the Needs you line', async ($, on) => {
  const { files, clock } = answerEngine(on)
  await startSession($)
  await $.tool.call({ tool: PROGRESS_TOOL, task: 'Ship it', steps: [{ title: 'Your call', state: 'blocked' }] })

  await clock.advance(10_000)

  expect(storedEntry(files)?.steps).toEqual([{ title: 'Your call', state: 'blocked' }])
  expect((await bandRows($)).some(row => row.includes('Needs you'))).toBe(false)
})
