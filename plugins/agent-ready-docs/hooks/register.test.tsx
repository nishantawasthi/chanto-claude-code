import type { On } from 'claude-code'
import type { Engine } from 'claude-code/testing'
import { expect, test } from 'claude-code/testing'

const BAND = {
  plugin: 'agent-ready-docs',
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

const PROMPT = 'Continue lane B.\nNext step: build.'
const HANDOFF_ANSWER = `Docs updated.\n\n\`\`\`handoff /work/orders\n${PROMPT}\n\`\`\``
const IN_REX = { REX_BLOCK: 'block:old' }
const CLAUDE_PROCESS_ID = '200'
const SHELL_PROCESS_ID = '100'
const WAITER_PROCESS_ID = '300'

type EngineSetup = {
  environment?: Record<string, string>
  parentCommandLine?: string
  failingProgram?: 'ps' | 'rex' | 'node'
  canExit?: boolean
  canFill?: boolean
  storedPrompts?: Record<string, string>
}

const REMOVED_FOLDER_NAME = 'removed'

function answerEngine(
  on: On,
  {
    environment = {},
    parentCommandLine = '-zsh',
    failingProgram,
    canExit = true,
    canFill = true,
    storedPrompts = {},
  }: EngineSetup = {},
) {
  const promptsByKey = new Map<string, unknown>(Object.entries(storedPrompts))
  const steps: string[] = []
  const toasts: string[] = []
  const commandLines: string[] = []

  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.cwd', () => ({ value: '/work/current' }))
  on('turn.complete', (_, e) => ({ text: e.answer }))
  on('env.get', (_, e) => ({ value: environment[e.name] }))

  on('fs.exists', (_, e) => ({ value: !e.path.endsWith(REMOVED_FOLDER_NAME) }))
  on('fs.stat', () => ({ value: { kind: 'dir', size: 0, mtimeMs: 0, isLink: false } }))
  on('store.get', (_, e) => ({ value: promptsByKey.get(e.key) }))
  on('store.set', (_, e) => {
    promptsByKey.set(e.key, e.value)
    return { value: undefined }
  })
  on('store.delete', (_, e) => {
    promptsByKey.delete(e.key)
    return { value: undefined }
  })

  on('command.run', (_, e) => {
    if (e.command === 'exit' && !canExit) throw new Error('a dialog is open')

    steps.push(`/${e.command}`)
    return {}
  })
  on('prompt.fill', (_, e) => {
    steps.push(`fill ${e.text}`)
    return canFill ? { isFilled: true, text: e.text, cursor: e.text.length } : { isFilled: false, refusal: 'dialog' }
  })
  on('ui.toast', (_, e) => {
    toasts.push(e.text)
    return { value: undefined }
  })
  on('process.hookEnv', () => ({ value: { CLAUDE_PID: CLAUDE_PROCESS_ID, CLAUDE_PLUGIN_ROOT: '/plugin', CLAUDE_PLUGIN_DATA: '/plugin-data' } }))
  on('process.run', (_, { argv }) => {
    const [program] = argv
    if (program === failingProgram) return { deny: `${program} failed` }

    const psAnswer = argv.includes('ppid=') ? SHELL_PROCESS_ID : parentCommandLine
    const stdout = { ps: psAnswer, node: WAITER_PROCESS_ID }[program ?? ''] ?? ''
    commandLines.push(argv.join(' '))

    return { value: { exitCode: 0, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })

  return { promptsByKey, steps, toasts, commandLines }
}

async function finishTurn($: Engine, answer: string, agentId?: string): Promise<void> {
  await $.turn.complete({ answer, agentId, turnId: 'turn-1', durationMs: 0, reason: 'answer', isAborted: false })
}

async function buttonLabels($: Engine): Promise<unknown[]> {
  const band = await $.ui.mount(BAND)
  const labels = (await band.findAll({ type: 'Button' })).map(button => button.props.label)
  await band.unmount()

  return labels
}

async function press($: Engine, key: string): Promise<void> {
  const band = await $.ui.mount(BAND)
  await band.press({ key })
  await band.unmount()
}

test('a turn that ends with a handoff shows the buttons', async ($, on) => {
  answerEngine(on, { environment: IN_REX })
  expect(await buttonLabels($)).toEqual([])

  await finishTurn($, HANDOFF_ANSWER)

  expect(await buttonLabels($)).toEqual(['Continue here', 'Restart here', 'Not now'])
})

test('the buttons stay after a later turn with no handoff', async ($, on) => {
  answerEngine(on, { environment: IN_REX })
  await finishTurn($, HANDOFF_ANSWER)

  await finishTurn($, 'Yes, the docs are committed.')

  expect(await buttonLabels($)).toEqual(['Continue here', 'Restart here', 'Not now'])
})

const WINDOWS = [
  { window: 'with room', maxRows: 7, bodyColumns: 66, effects: ['clears this chat', 'exits and starts fresh'] },
  { window: 'too short', maxRows: 6, bodyColumns: 66, effects: [] },
  { window: 'too narrow', maxRows: 7, bodyColumns: 65, effects: [] },
]

for (const { window, maxRows, bodyColumns, effects } of WINDOWS) {
  test(`a window ${window} shows every button, and what each does only where that fits`, async ($, on) => {
    answerEngine(on, { environment: IN_REX })
    await finishTurn($, HANDOFF_ANSWER)

    const band = await $.ui.mount({ ...BAND, props: { ...BAND.props, maxRows, bodyColumns } })
    const shownEffects = (await band.findAll({ type: 'Text', text: /^(clears this|exits and)/ })).map(effect => effect.text)

    expect(shownEffects).toEqual(effects)
    expect(await band.findAll({ type: 'Button' })).toHaveLength(3)
    await band.unmount()
  })
}

test('the buttons are away while Claude works', async ($, on) => {
  answerEngine(on, { environment: IN_REX })
  await finishTurn($, HANDOFF_ANSWER)

  const band = await $.ui.mount({ ...BAND, props: { ...BAND.props, isWorking: true } })

  expect(await band.findAll({ type: 'Button' })).toEqual([])
  await band.unmount()
})

test('a handoff written by a subagent shows no buttons', async ($, on) => {
  answerEngine(on, { environment: IN_REX })

  await finishTurn($, HANDOFF_ANSWER, 'agent-7')

  expect(await buttonLabels($)).toEqual([])
})

const NO_RESTART: { place: string; setup: EngineSetup }[] = [
  { place: 'outside Rex', setup: {} },
  { place: 'where no shell waits under Claude', setup: { environment: IN_REX, parentCommandLine: 'zsh -ic claude' } },
  { place: 'where programs cannot be listed', setup: { environment: IN_REX, failingProgram: 'ps' } },
]

for (const { place, setup } of NO_RESTART) {
  test(`${place} there is no Restart here button`, async ($, on) => {
    answerEngine(on, setup)

    await finishTurn($, HANDOFF_ANSWER)

    expect(await buttonLabels($)).toEqual(['Continue here', 'Not now'])
  })
}

test('Continue here clears the chat, then pastes the prompt', async ($, on) => {
  const { steps } = answerEngine(on)
  await finishTurn($, HANDOFF_ANSWER)

  await press($, 'continue-here')

  expect(steps).toEqual(['/clear', `fill ${PROMPT}`])
  expect(await buttonLabels($)).toEqual([])
})

test('a prompt that could not be pasted is reported and its buttons come back', async ($, on) => {
  const { toasts } = answerEngine(on, { canFill: false })
  await finishTurn($, HANDOFF_ANSWER)

  await press($, 'continue-here')

  expect(toasts).toEqual([expect.stringMatching(/Could not paste the handoff prompt/)])
  expect(await buttonLabels($)).toEqual(['Continue here', 'Not now'])
})

test('Restart here launches the restart with its start command, then exits Claude', async ($, on) => {
  const { promptsByKey, steps, commandLines } = answerEngine(on, { environment: IN_REX })
  await finishTurn($, HANDOFF_ANSWER)

  await press($, 'restart-here')

  const [handoffKey] = promptsByKey.keys()
  const startCommand = `cd '/work/orders' && AGENT_READY_DOCS_HANDOFF_KEY=${handoffKey} claude`
  expect([...promptsByKey.values()]).toEqual([PROMPT])
  expect(commandLines.at(-1)).toBe(`node /plugin/restart/launch.ts /plugin-data ${CLAUDE_PROCESS_ID} block:old ${startCommand}`)
  expect(steps).toEqual(['/exit'])
})

const FAILED_RESTARTS: { cause: string; setup: EngineSetup; folder: string; reason: RegExp }[] = [
  { cause: 'the restart cannot launch', setup: { failingProgram: 'node' }, folder: '/work/orders', reason: /this chat stays open.*node failed/ },
  { cause: 'Rex cannot reach the pane', setup: { failingProgram: 'rex' }, folder: '/work/orders', reason: /rex failed/ },
  { cause: 'Claude does not exit', setup: { canExit: false }, folder: '/work/orders', reason: /this chat stays open/ },
  { cause: 'the folder is not a full path', setup: {}, folder: '~/orders', reason: /~\/orders is not a full path/ },
  { cause: 'the folder is gone', setup: {}, folder: `/work/${REMOVED_FOLDER_NAME}`, reason: /There is no folder \/work\/removed/ },
]

for (const { cause, setup, folder, reason } of FAILED_RESTARTS) {
  test(`this session and its buttons stay when ${cause}`, async ($, on) => {
    const { promptsByKey, steps, toasts } = answerEngine(on, { environment: IN_REX, ...setup })
    await finishTurn($, HANDOFF_ANSWER.replace('/work/orders', folder))

    await press($, 'restart-here')

    expect(steps).toEqual([])
    expect(toasts).toEqual([expect.stringMatching(reason)])
    expect([...promptsByKey]).toEqual([])
    expect(await buttonLabels($)).toEqual(['Continue here', 'Restart here', 'Not now'])
  })
}

test('a restart that Claude refuses to exit for types nothing later', async ($, on) => {
  const { commandLines } = answerEngine(on, { environment: IN_REX, canExit: false })
  await finishTurn($, HANDOFF_ANSWER)

  await press($, 'restart-here')

  expect(commandLines.at(-1)).toBe(`kill ${WAITER_PROCESS_ID}`)
})

test('Not now hides the buttons and pastes nothing', async ($, on) => {
  const { steps } = answerEngine(on)
  await finishTurn($, HANDOFF_ANSWER)

  await press($, 'not-now')

  expect(steps).toEqual([])
  expect(await buttonLabels($)).toEqual([])
})

const RESTARTED: EngineSetup = {
  environment: { AGENT_READY_DOCS_HANDOFF_KEY: 'key-1' },
  storedPrompts: { 'key-1': PROMPT },
}

test('a new session pastes the prompt it was given, once', async ($, on) => {
  const { steps } = answerEngine(on, RESTARTED)

  await $.session.start({ cwd: '/work/orders', surface: 'terminal', isInteractive: true })
  await $.session.start({ cwd: '/work/orders', surface: 'terminal', isInteractive: true })

  expect(steps).toEqual([`fill ${PROMPT}`])
})

test('a new session that cannot take the prompt yet offers it with the buttons', async ($, on) => {
  answerEngine(on, { ...RESTARTED, canFill: false })

  await $.session.start({ cwd: '/work/orders', surface: 'terminal', isInteractive: true })

  expect(await buttonLabels($)).toEqual(['Continue here', 'Not now'])
})
