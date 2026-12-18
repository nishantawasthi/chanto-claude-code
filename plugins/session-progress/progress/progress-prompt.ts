import type { PromptComposeSection } from 'claude-code'

import { STEP_STATES } from './progress-model'

export const PROGRESS_TOOL_NAME = 'mcp__session-progress__progress'
export const PROGRESS_SECTION_ID = 'session-progress:progress'
const SCRIPT_TOOL_NAME = 'REPL'

// Where the model reaches tools only from inside a script, a plugin tool is found by search alone, so the prompt names the call and its input.
function progressCallLines(offeredTools: readonly string[]): string[] | undefined {
  if (offeredTools.includes(SCRIPT_TOOL_NAME)) {
    return [
      `Call \`await tools["${PROGRESS_TOOL_NAME}"]({ task, steps })\` from a script once the plan of a task with steps forms, then each time a step changes state, and send the task and the whole list of steps each time.`,
      `Each step is \`{ title, state }\`, and state is one of ${STEP_STATES.join(', ')}.`,
    ]
  }
  if (offeredTools.includes(PROGRESS_TOOL_NAME)) {
    return [
      `Call the \`${PROGRESS_TOOL_NAME}\` tool once the plan of a task with steps forms, then each time a step changes state, and send the task and the whole list of steps each time.`,
    ]
  }

  return undefined
}

export function progressPromptSection(offeredTools: readonly string[]): PromptComposeSection | undefined {
  const callLines = progressCallLines(offeredTools)
  if (callLines === undefined) return undefined

  const text = [
    '# Session progress',
    "The user follows this session's task and its steps in a band above the prompt, and the band shows only what the progress tool was sent.",
    ...callLines,
    'Send each change as it happens, in the script or reply that finishes the step, so several step changes are never saved for one later call, and send the whole list again after a compaction.',
    "Mark a step blocked only while it waits on the user's answer or action, because the user is told a blocked step needs them; a step that waits on other work, such as a merge, an agent or a test run, stays waiting.",
    'Only the main session calls it; a subagent or teammate leaves it alone.',
  ].join('\n')

  return { id: PROGRESS_SECTION_ID, text, scope: 'session' }
}
