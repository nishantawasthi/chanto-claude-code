import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import { findHandoff } from '../handoff/handoff-block'
import type { Handoff } from '../types'

const REX_START_TIMEOUT_MS = 10_000

const pendingHandoff = atom({ plugin: 'agent-ready-docs', key: 'handoff' } as const, null, { shape: 'handoff-1' })

async function fillPrompt($: EngineInterface, prompt: string): Promise<void> {
  const { isFilled } = await $.prompt.fill({ text: prompt })
  if (!isFilled) $.ui.toast('Could not paste the handoff prompt. Copy it from the old chat, which /resume opens.')
}

async function pasteIntoClearedChat($: EngineInterface, { prompt }: Handoff): Promise<void> {
  await $.command.run({ command: 'clear' })
  await update($, pendingHandoff, () => null)
  await fillPrompt($, prompt)
}

async function moveToNewRexTab($: EngineInterface, { prompt, folder }: Handoff, currentBlock: string): Promise<void> {
  const startFolder = folder ?? (await $.session.cwd())
  const newTab = ['rex', 'run', '--interactive', '--cwd', startFolder, '--env', `HANDOFF_PROMPT=${prompt}`, '--', 'claude']
  const { exitCode, stderr } = await $.process.run(newTab, { timeoutMs: REX_START_TIMEOUT_MS })

  if (exitCode !== 0) {
    $.ui.toast(`Rex could not open a new session, so this one stays open. ${stderr.trim()}`)
    return
  }

  await update($, pendingHandoff, () => null)

  const { exitCode: closeExitCode } = await $.process.run(['rex', 'block', 'close', currentBlock])
  if (closeExitCode !== 0) $.ui.toast('The new session is open. Rex did not close this one, so close it yourself.')
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const started = await next(e)
    const handedOverPrompt = await $.env.get('HANDOFF_PROMPT')
    if (handedOverPrompt === undefined) return started

    // Programs this session starts, and a reload of this mod, must not get the prompt again.
    await $.env.set('HANDOFF_PROMPT', undefined)
    await fillPrompt($, handedOverPrompt)

    return started
  })

  on('turn.complete', async ($, e, next) => {
    const handoff = e.agentId === undefined ? findHandoff(e.answer) : undefined
    if (handoff !== undefined) await update($, pendingHandoff, () => handoff)

    return next(e)
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const handoff = await read($, pendingHandoff)
    if (handoff === null || e.props.hasSurvey) return next(e)

    const rexBlock = await $.env.get('REX_BLOCK')
    const { Box, Button, Text } = $.ui.resolve(e)

    return (
      <Box gap="sm">
        <Text>Handoff ready. Paste it into:</Text>
        <Button key="clear" label="Clear" onPress={() => pasteIntoClearedChat($, handoff)} />
        {rexBlock !== undefined && (
          <Button key="new-session" label="New session" onPress={() => moveToNewRexTab($, handoff, rexBlock)} />
        )}
        <Button key="dismiss" label="Dismiss" onPress={() => update($, pendingHandoff, () => null)} />
      </Box>
    )
  })
}
