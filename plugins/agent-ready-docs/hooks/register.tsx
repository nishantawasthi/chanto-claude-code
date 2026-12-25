import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import { drawHandoffBand, PANEL_COLUMNS, PANEL_ROWS } from '../handoff/handoff-band'
import { findHandoff } from '../handoff/handoff-block'
import { isWaitingShell, restartCommand } from '../handoff/restart-command'
import type { Handoff, OfferedHandoff } from '../types'

type RestartTarget = { claudeProcessId: string; rexBlock: string }
type PreparedRestart = { waiterProcessId: string; handoffKey: string }

const PROGRAM_TIMEOUT_MS = 10_000

const pendingHandoff = atom({ plugin: 'agent-ready-docs', key: 'handoff' } as const, null, { shape: 'handoff-2' })

async function offerHandoff($: EngineInterface, handoff: Handoff): Promise<void> {
  const canRestart = (await findRestartTarget($)) !== undefined
  await update($, pendingHandoff, () => ({ ...handoff, canRestart }))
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

async function runProgram($: EngineInterface, argv: string[]): Promise<string> {
  const { exitCode, stdout, stderr } = await $.process.run(argv, { timeoutMs: PROGRAM_TIMEOUT_MS })
  if (exitCode !== 0) throw new Error(stderr.trim())

  return stdout.trim()
}

async function isFolder($: EngineInterface, path: string): Promise<boolean> {
  if (!(await $.fs.exists(path))) return false

  const { kind } = await $.fs.stat(path)
  return kind === 'dir'
}

async function findRestartTarget($: EngineInterface): Promise<RestartTarget | undefined> {
  const rexBlock = await $.env.get('REX_BLOCK')
  if (rexBlock === undefined) return undefined

  try {
    const { CLAUDE_PID: claudeProcessId } = await $.process.hookEnv()
    if (claudeProcessId === undefined) return undefined

    const shellProcessId = await runProgram($, ['ps', '-o', 'ppid=', '-p', claudeProcessId])
    const shellCommandLine = await runProgram($, ['ps', '-o', 'args=', '-p', shellProcessId])

    return isWaitingShell(shellCommandLine) ? { claudeProcessId, rexBlock } : undefined
  } catch (error) {
    $.ui.log(`Restart here is hidden, because the shell under Claude could not be read. ${error}`, { to: 'debug' })
    return undefined
  }
}

async function typeStartCommandAfterExit($: EngineInterface, { claudeProcessId, rexBlock }: RestartTarget, startCommand: string): Promise<string> {
  const { CLAUDE_PLUGIN_ROOT: pluginRoot, CLAUDE_PLUGIN_DATA: logFolder } = await $.process.hookEnv()
  if (pluginRoot === undefined || logFolder === undefined) throw new Error('The folders of this plugin are unknown.')

  return runProgram($, ['node', `${pluginRoot}/restart/launch.ts`, logFolder, claudeProcessId, rexBlock, startCommand])
}

async function checkStartFolder($: EngineInterface, folder: string): Promise<void> {
  if (!folder.startsWith('/')) throw new Error(`The folder ${folder} is not a full path.`)
  if (!(await isFolder($, folder))) throw new Error(`There is no folder ${folder}.`)
}

async function prepareRestart($: EngineInterface, { prompt, folder }: Handoff): Promise<PreparedRestart> {
  const target = await findRestartTarget($)
  if (target === undefined) throw new Error('No shell is waiting under Claude.')

  const startFolder = folder ?? (await $.session.cwd())
  await checkStartFolder($, startFolder)
  await runProgram($, ['rex', 'block', 'inspect', target.rexBlock])

  const handoffKey = crypto.randomUUID()
  await $.store.set(handoffKey, prompt)

  try {
    const waiterProcessId = await typeStartCommandAfterExit($, target, restartCommand({ folder: startFolder, handoffKey }))
    return { waiterProcessId, handoffKey }
  } catch (error) {
    await $.store.delete(handoffKey)
    throw error
  }
}

async function exitIntoRestart($: EngineInterface, { waiterProcessId, handoffKey }: PreparedRestart): Promise<void> {
  try {
    await $.command.run({ command: 'exit' })
  } catch (error) {
    await $.store.delete(handoffKey)
    await runProgram($, ['kill', waiterProcessId])
    throw error
  }
}

async function restartInSamePane($: EngineInterface, handoff: OfferedHandoff): Promise<void> {
  await dropHandoff($)

  try {
    await exitIntoRestart($, await prepareRestart($, handoff))
  } catch (error) {
    await update($, pendingHandoff, () => handoff)
    $.ui.toast(`Could not restart here, so this chat stays open. ${error}`)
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

    const { maxRows, bodyColumns } = e.props

    return drawHandoffBand($.ui.resolve(e), {
      promptFirstLine: handoff.prompt.split('\n', 1).join(),
      hasRoomForPanel: e.surface === 'terminal' && maxRows >= PANEL_ROWS && bodyColumns >= PANEL_COLUMNS,
      continueHere: () => pasteIntoClearedChat($, handoff),
      restartHere: handoff.canRestart ? () => restartInSamePane($, handoff) : undefined,
      hideBand: () => dropHandoff($),
    })
  })
}
