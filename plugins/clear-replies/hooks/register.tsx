import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import { drawExplainButtons } from '../explain/explain-buttons'
import type { Explanation } from '../types'

const hasReplyToExplain = atom({ plugin: 'clear-replies', key: 'hasReplyToExplain' } as const, false, { shape: 'has-reply-1' })

async function askForExplanation($: EngineInterface, { name, request }: Explanation): Promise<void> {
  await update($, hasReplyToExplain, () => false)

  const { drop: refusal } = await $.prompt.submit({ text: request, asUser: true })
  if (refusal === undefined) return

  await update($, hasReplyToExplain, () => true)
  $.ui.toast(`Could not ask for "${name}". ${refusal}`)
}

export const register: Register = on => {
  on('turn.complete', async ($, e, next) => {
    if (e.agentId === undefined) {
      const isFullReply = e.reason === 'answer' && e.answer.trim() !== ''
      await update($, hasReplyToExplain, () => isFullReply)
    }

    return next(e)
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const canExplain = await read($, hasReplyToExplain)
    if (!canExplain || e.props.hasSurvey || e.props.isWorking) return next(e)

    return drawExplainButtons($.ui.resolve(e), explanation => askForExplanation($, explanation))
  })
}
