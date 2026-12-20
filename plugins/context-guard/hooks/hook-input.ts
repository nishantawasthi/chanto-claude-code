import type { ScriptOutcome } from '../cut/text-fields.ts';
import type { CapScope, LoggedIds } from '../store/caps-log.ts';

const SCRIPT_TOOL_NAME = 'REPL';
// Ids become folder and file names, so anything that could climb out of the results folder is refused.
const SAFE_ID = /^[\w-]+$/;

export type AgentScript = { sessionId: string, toolUseId: string, scriptCode: string };

export type ScriptHookInput = { sessionId: string, toolUseId: string, scope: CapScope, scriptCode: string, scriptOutcome: ScriptOutcome };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function safeIdOf(value: unknown): string | undefined {
  return typeof value === 'string' && SAFE_ID.test(value) ? value : undefined;
}

export function loggedIdsOf(hookPayload: unknown): LoggedIds {
  if (!isRecord(hookPayload)) return {};

  return { sessionId: safeIdOf(hookPayload.session_id), toolUseId: safeIdOf(hookPayload.tool_use_id) };
}

function scriptCodeOf(toolInput: unknown, scriptOutcome: ScriptOutcome): string {
  if (isRecord(toolInput) && typeof toolInput.code === 'string') return toolInput.code;
  return typeof scriptOutcome.code === 'string' ? scriptOutcome.code : '';
}

/** An agent's script about to run, or undefined for the main session and any other tool; throws on unsafe ids. */
export function agentScriptOf(hookPayload: unknown): AgentScript | undefined {
  if (!isRecord(hookPayload) || hookPayload.tool_name !== SCRIPT_TOOL_NAME) return undefined;
  if (typeof hookPayload.agent_id !== 'string' || !isRecord(hookPayload.tool_input)) return undefined;

  const { sessionId, toolUseId } = loggedIdsOf(hookPayload);
  if (!sessionId || !toolUseId) throw new TypeError('The hook input has no usable session_id or tool_use_id.');

  const scriptCode = typeof hookPayload.tool_input.code === 'string' ? hookPayload.tool_input.code : '';
  return { sessionId, toolUseId, scriptCode };
}

/** The script's ids, code and outcome, or undefined for any other tool; throws when a script result has unsafe ids. */
export function scriptHookInputOf(hookPayload: unknown): ScriptHookInput | undefined {
  if (!isRecord(hookPayload) || hookPayload.tool_name !== SCRIPT_TOOL_NAME) return undefined;
  if (!isRecord(hookPayload.tool_response)) return undefined;

  const { sessionId, toolUseId } = loggedIdsOf(hookPayload);
  if (!sessionId || !toolUseId) throw new TypeError('The hook input has no usable session_id or tool_use_id.');

  const scriptOutcome = hookPayload.tool_response;
  const scope: CapScope = typeof hookPayload.agent_id === 'string' ? 'agent' : 'main';
  return { sessionId, toolUseId, scope, scriptCode: scriptCodeOf(hookPayload.tool_input, scriptOutcome), scriptOutcome };
}
