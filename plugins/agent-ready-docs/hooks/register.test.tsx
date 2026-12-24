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

type EngineSetup = { environment?: Record<string, string>; failingCommand?: 'run' | 'block'; canFill?: boolean }

function answerEngine(on: On, { environment = {}, failingCommand, canFill = true }: EngineSetup = {}) {
  const variables = new Map(Object.entries(environment))
  const steps: string[] = []
  const toasts: string[] = []
  const rexCalls: (readonly string[])[] = []

  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.cwd', () => ({ value: '/work/current' }))
  on('turn.complete', (_, e) => ({ text: e.answer }))
  on('env.get', (_, e) => ({ value: variables.get(e.name) }))
  on('env.set', (_, e) => {
    if (e.value === undefined) variables.delete(e.name)
    return { value: {} }
  })

  on('command.run', (_, e) => {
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
  on('process.run', (_, e) => {
    rexCalls.push(e.argv)
    const hasFailed = e.argv.includes(failingCommand ?? '')
    const stderr = hasFailed ? 'no server' : ''
    return { value: { exitCode: hasFailed ? 1 : 0, stdout: '', stderr, isStdoutTruncated: false, isStderrTruncated: false } }
  })

  return { variables, steps, toasts, rexCalls }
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

  expect(await buttonLabels($)).toEqual(['Clear', 'New session', 'Dismiss'])
})

test('the buttons stay after a later turn with no handoff', async ($, on) => {
  answerEngine(on, { environment: IN_REX })
  await finishTurn($, HANDOFF_ANSWER)

  await finishTurn($, 'Yes, the docs are committed.')

  expect(await buttonLabels($)).toEqual(['Clear', 'New session', 'Dismiss'])
})

test('a handoff written by a subagent shows no buttons', async ($, on) => {
  answerEngine(on, { environment: IN_REX })

  await finishTurn($, HANDOFF_ANSWER, 'agent-7')

  expect(await buttonLabels($)).toEqual([])
})

test('outside Rex there is no New session button', async ($, on) => {
  answerEngine(on)

  await finishTurn($, HANDOFF_ANSWER)

  expect(await buttonLabels($)).toEqual(['Clear', 'Dismiss'])
})

test('Clear clears the chat, then pastes the prompt', async ($, on) => {
  const { steps } = answerEngine(on)
  await finishTurn($, HANDOFF_ANSWER)

  await press($, 'clear')

  expect(steps).toEqual(['/clear', `fill ${PROMPT}`])
  expect(await buttonLabels($)).toEqual([])
})

test('a prompt that could not be pasted is reported', async ($, on) => {
  const { toasts } = answerEngine(on, { canFill: false })
  await finishTurn($, HANDOFF_ANSWER)

  await press($, 'clear')

  expect(toasts).toEqual([expect.stringMatching(/Could not paste the handoff prompt/)])
})

test('New session opens a tab in the handoff folder, then closes this one', async ($, on) => {
  const { rexCalls } = answerEngine(on, { environment: IN_REX })
  await finishTurn($, HANDOFF_ANSWER)

  await press($, 'new-session')

  expect(rexCalls).toEqual([
    ['rex', 'run', '--interactive', '--cwd', '/work/orders', '--env', `HANDOFF_PROMPT=${PROMPT}`, '--', 'claude'],
    ['rex', 'block', 'close', 'block:old'],
  ])
})

test('a new tab that does not open leaves this session and its buttons', async ($, on) => {
  const { rexCalls, toasts } = answerEngine(on, { environment: IN_REX, failingCommand: 'run' })
  await finishTurn($, HANDOFF_ANSWER)

  await press($, 'new-session')

  expect(rexCalls.length).toBe(1)
  expect(toasts).toEqual([expect.stringMatching(/this one stays open. no server/)])
  expect(await buttonLabels($)).toEqual(['Clear', 'New session', 'Dismiss'])
})

test('a tab that does not close is reported', async ($, on) => {
  const { toasts } = answerEngine(on, { environment: IN_REX, failingCommand: 'block' })
  await finishTurn($, HANDOFF_ANSWER)

  await press($, 'new-session')

  expect(toasts).toEqual([expect.stringMatching(/close it yourself/)])
})

test('Dismiss hides the buttons and pastes nothing', async ($, on) => {
  const { steps } = answerEngine(on)
  await finishTurn($, HANDOFF_ANSWER)

  await press($, 'dismiss')

  expect(steps).toEqual([])
  expect(await buttonLabels($)).toEqual([])
})

test('a new session pastes the prompt it was given, once', async ($, on) => {
  const { steps, variables } = answerEngine(on, { environment: { HANDOFF_PROMPT: PROMPT } })

  await $.session.start({ cwd: '/work/orders', surface: 'terminal', isInteractive: true })
  await $.session.start({ cwd: '/work/orders', surface: 'terminal', isInteractive: true })

  expect(steps).toEqual([`fill ${PROMPT}`])
  expect(variables.has('HANDOFF_PROMPT')).toBe(false)
})
