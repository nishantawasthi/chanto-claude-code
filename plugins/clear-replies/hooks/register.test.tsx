import type { On } from 'claude-code'
import type { Engine } from 'claude-code/testing'
import { expect, test } from 'claude-code/testing'

const BAND = {
  plugin: 'clear-replies',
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

const FINISHED_TURN = { answer: 'The file is ready.', turnId: 'turn-1', durationMs: 0, reason: 'answer', isAborted: false } as const

function answerEngine(on: On, { refusal }: { refusal?: string } = {}) {
  const requests: string[] = []
  const toasts: string[] = []

  on('turn.complete', (_, e) => ({ text: e.answer }))
  on('prompt.submit', (_, e) => {
    if (refusal !== undefined) return { drop: refusal }

    requests.push(e.text)
    return { text: e.text }
  })
  on('ui.toast', (_, e) => {
    toasts.push(e.text)
    return { value: undefined }
  })

  return { requests, toasts }
}

async function buttonLabels($: Engine, props: { isWorking?: boolean; hasSurvey?: boolean } = {}): Promise<unknown[]> {
  const band = await $.ui.mount({ ...BAND, props: { ...BAND.props, ...props } })
  const labels = (await band.findAll({ type: 'Button' })).map(button => button.props.label)
  await band.unmount()

  return labels
}

async function press($: Engine, key: string): Promise<void> {
  const band = await $.ui.mount(BAND)
  await band.press({ key })
  await band.unmount()
}

test('a finished reply shows both buttons', async ($, on) => {
  answerEngine(on)
  expect(await buttonLabels($)).toEqual([])

  await $.turn.complete(FINISHED_TURN)

  expect(await buttonLabels($)).toEqual(['Simpler', 'More detail'])
})

const TURNS_WITH_NOTHING_TO_EXPLAIN = [
  { ending: 'that was interrupted', turn: { ...FINISHED_TURN, reason: 'aborted', isAborted: true } },
  { ending: 'that failed', turn: { ...FINISHED_TURN, reason: 'error' } },
  { ending: 'with no text', turn: { ...FINISHED_TURN, answer: '' } },
] as const

for (const { ending, turn } of TURNS_WITH_NOTHING_TO_EXPLAIN) {
  test(`a turn ${ending} takes the buttons away`, async ($, on) => {
    answerEngine(on)
    await $.turn.complete(FINISHED_TURN)

    await $.turn.complete(turn)

    expect(await buttonLabels($)).toEqual([])
  })
}

test("an agent's report shows no buttons", async ($, on) => {
  answerEngine(on)

  await $.turn.complete({ ...FINISHED_TURN, agentId: 'agent-1' })

  expect(await buttonLabels($)).toEqual([])
})

for (const busy of [{ isWorking: true }, { hasSurvey: true }]) {
  test(`the buttons wait while ${Object.keys(busy).join()}`, async ($, on) => {
    answerEngine(on)
    await $.turn.complete(FINISHED_TURN)

    expect(await buttonLabels($, busy)).toEqual([])
  })
}

const REQUESTS = [
  { key: 'simpler', text: 'Simpler: say your last reply again in easier words.' },
  { key: 'more-detail', text: 'More detail: explain your last reply more fully.' },
]

for (const { key, text } of REQUESTS) {
  test(`pressing ${key} asks once and hides the buttons`, async ($, on) => {
    const { requests } = answerEngine(on)
    await $.turn.complete(FINISHED_TURN)

    await press($, key)

    expect(requests).toEqual([text])
    expect(await buttonLabels($)).toEqual([])
  })
}

test('a refused request says why and keeps the buttons', async ($, on) => {
  const { toasts } = answerEngine(on, { refusal: 'The session is stopped.' })
  await $.turn.complete(FINISHED_TURN)

  await press($, 'simpler')

  expect(toasts).toEqual(['Could not ask for "Simpler". The session is stopped.'])
  expect(await buttonLabels($)).toEqual(['Simpler', 'More detail'])
})
