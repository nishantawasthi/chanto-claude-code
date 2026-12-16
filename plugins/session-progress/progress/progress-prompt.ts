import type { PromptComposeSection } from 'claude-code'

export const PROGRESS_TOOL_NAME = 'mcp__session-progress__progress'
const SCRIPT_TOOL_NAME = 'REPL'
const PROMPT_SECTION_ID = 'session-progress:progress'

// Where the model reaches tools only from inside a script, a plugin tool is found by search alone, so the prompt names the call.
function progressCallForm(offeredTools: readonly string[]): string | undefined {
  if (offeredTools.includes(SCRIPT_TOOL_NAME)) return `\`await tools["${PROGRESS_TOOL_NAME}"]({ task, steps })\` from a script`
  if (offeredTools.includes(PROGRESS_TOOL_NAME)) return `the \`${PROGRESS_TOOL_NAME}\` tool`

  return undefined
}

export function progressPromptSection(offeredTools: readonly string[]): PromptComposeSection | undefined {
  const callForm = progressCallForm(offeredTools)
  if (callForm === undefined) return undefined

  const text = [
    '# Session progress',
    "The user follows this session's task and its steps in a band above the prompt, and the band shows only what the progress tool was sent.",
    `Call ${callForm} once the plan of a task with steps forms, then each time a step changes state, and send the task and the whole list of steps each time.`,
  ].join('\n')

  return { id: PROMPT_SECTION_ID, text, scope: 'session' }
}
