import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import { drawHandoffBand, PANEL_COLUMNS, PANEL_ROWS } from '../handoff/handoff-band'
import { findHandoff } from '../handoff/handoff-block'
import type { Handoff } from '../types'

const REX_TIMEOUT_MS = 10_000

const pendingHandoff = atom({ plugin: 'agent-ready-docs', key: 'handoff' } as const, null, { shape: 'handoff-1' })

async function offerHandoff($: EngineInterface, handoff: Handoff): Promise<void> {
  await update($, pendingHandoff, () => handoff)
}

async function dropHandoff($: EngineInterface): Promise<void> {
  await update($, pendingHandoff, () => null)
}

async function pasteHandoff($: EngineInterface, handoff: Handoff): Promise<void> {
  const { isFilled } = await $.prompt.fill({ text: handoff.prompt })
  if (isFilled) return dropHandoff($)

  await offerHandoff($, handoff)
  $.ui.toast('Could not paste the handoff prompt. Press Continue here to try again.')
}

async function pasteIntoClearedChat($: EngineInterface, handoff: Handoff): Promise<void> {
  await $.command.run({ command: 'clear' })
  await pasteHandoff($, handoff)
}

async function runRex($: EngineInterface, rexArguments: string[]): Promise<void> {
  const { exitCode, stderr } = await $.process.run(['rex', ...rexArguments], { timeoutMs: REX_TIMEOUT_MS })
  if (exitCode !== 0) throw new Error(stderr.trim())
}

async function isFolder($: EngineInterface, path: string): Promise<boolean> {
  if (!(await $.fs.exists(path))) return false

  const { kind } = await $.fs.stat(path)
  return kind === 'dir'
}

async function openRexTab($: EngineInterface, { prompt, folder }: Handoff): Promise<void> {
  const startFolder = folder ?? (await $.session.cwd())
  if (!(await isFolder($, startFolder))) throw new Error(`There is no folder ${startFolder}.`)

  const handoffKey = crypto.randomUUID()
  await $.store.set(handoffKey, prompt)

  try {
    const keyForNewTab = `AGENT_READY_DOCS_HANDOFF_KEY=${handoffKey}`
    await runRex($, ['run', '--interactive', '--cwd', startFolder, '--env', keyForNewTab, '--', 'claude'])
  } catch (error) {
    await $.store.delete(handoffKey)
    throw error
  }
}

async function moveToNewRexTab($: EngineInterface, handoff: Handoff, currentBlock: string): Promise<void> {
  await dropHandoff($)

  try {
    await openRexTab($, handoff)
  } catch (error) {
    await offerHandoff($, handoff)
    $.ui.toast(`Could not open a new tab, so this chat stays open. ${error}`)
    return
  }

  try {
    await runRex($, ['block', 'close', currentBlock])
  } catch (error) {
    $.ui.toast(`The new tab is open. Rex did not close this one, so close it yourself. ${error}`)
  }
}

async function takeHandedOverPrompt($: EngineInterface): Promise<string | undefined> {
  const handoffKey = await $.env.get('AGENT_READY_DOCS_HANDOFF_KEY')
  if (handoffKey === undefined) return undefined

  const prompt = await $.store.get(handoffKey)
  await $.store.delete(handoffKey)

  return typeof prompt === 'string' ? prompt : undefined
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const started = await next(e)
    const prompt = await takeHandedOverPrompt($)
    if (prompt !== undefined) await pasteHandoff($, { prompt })

    return started
  })

  on('turn.complete', async ($, e, next) => {
    const handoff = e.agentId === undefined ? findHandoff(e.answer) : undefined
    if (handoff !== undefined) await offerHandoff($, handoff)

    return next(e)
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const handoff = await read($, pendingHandoff)
    if (handoff === null || e.props.hasSurvey || e.props.isWorking) return next(e)

    const rexBlock = await $.env.get('REX_BLOCK')
    const { maxRows, bodyColumns } = e.props

    return drawHandoffBand($.ui.resolve(e), {
      promptFirstLine: handoff.prompt.split('\n', 1).join(),
      hasRoomForPanel: e.surface === 'terminal' && maxRows >= PANEL_ROWS && bodyColumns >= PANEL_COLUMNS,
      continueHere: () => pasteIntoClearedChat($, handoff),
      continueInNewTab: rexBlock === undefined ? undefined : () => moveToNewRexTab($, handoff, rexBlock),
      hideBand: () => dropHandoff($),
    })
  })
}
