#!/usr/bin/env node
// PostToolUse for Write|Edit|MultiEdit|NotebookEdit|Skill, and UserPromptExpansion. Always exits 0.

import fs from 'fs';
import path from 'path';
import os from 'os';
import { commentMarkerFor } from '../checks/source-text.ts';
import { newContentOf } from './hook-input.ts';
import type { HookPayload } from './hook-input.ts';

// A typed /clean-code never calls the Skill tool; it arrives as UserPromptExpansion with command_name.
const CLEAN_CODE_SKILL = /(^|[:/])clean-code$/;

/** A folder in the shared system temp folder is named after the user, so another account on the machine cannot use or block it. */
function userTemporaryFolderName() {
  try {
    return `clean-code-guard-${os.userInfo().username.replace(/[^\w-]/g, '_')}`;
  } catch (error) {
    // os.userInfo throws when the account has no passwd entry; the plain name is then the best that is left.
    return 'clean-code-guard';
  }
}

/** The plugin's data folder outlives updates; the system temp folder serves a copy run outside the plugin. */
function stateDirectory() {
  if (process.env.CLEAN_CODE_STATE_DIR) return process.env.CLEAN_CODE_STATE_DIR;
  if (process.env.CLAUDE_PLUGIN_DATA) return path.join(process.env.CLAUDE_PLUGIN_DATA, 'state');
  return path.join(os.tmpdir(), userTemporaryFolderName(), 'state');
}

/** The lead's file is <session>.jsonl, a subagent's is <session>.<agentId>.jsonl; each scope only appends to its own. */
function stateFileFor(sessionId: string, agentId?: string): string {
  const scopeName = [sessionId, agentId].filter((name): name is string => Boolean(name)).map(name => name.replace(/[^\w-]/g, '_')).join('.');
  return path.join(stateDirectory(), `${scopeName}.jsonl`);
}

function skillStateFileFor(sessionId: string): string {
  return stateFileFor(sessionId).replace(/\.jsonl$/, '.skill.jsonl');
}

function appendSkillEvent(payload: HookPayload, eventName: string): void {
  if (!payload.session_id) return;

  const skillEvent = { t: Date.now(), agent: payload.agent_id || null, event: eventName };
  fs.mkdirSync(stateDirectory(), { recursive: true });
  fs.appendFileSync(skillStateFileFor(payload.session_id), JSON.stringify(skillEvent) + '\n');
}

/** Event names recorded for the payload's own agent scope. A missing file is no events; an unreadable one throws. */
function skillEventsOf(payload: HookPayload): string[] {
  if (!payload.session_id) return [];

  const skillStateFile = skillStateFileFor(payload.session_id);
  if (!fs.existsSync(skillStateFile)) return [];

  const scope = payload.agent_id || null;
  const eventNames: string[] = [];

  for (const line of fs.readFileSync(skillStateFile, 'utf8').split('\n')) {
    try {
      const skillEvent = JSON.parse(line);
      if (skillEvent.agent === scope) eventNames.push(skillEvent.event);
    } catch (error) {
      continue;
    }
  }
  return eventNames;
}

function invokedSkillNameOf(payload: HookPayload): string {
  if (payload.hook_event_name === 'UserPromptExpansion') return payload.command_name || '';
  return payload.tool_name === 'Skill' ? (payload.tool_input || {}).skill || '' : '';
}

function recordHookEvent(input: string): void {
  if ((process.env.CLEAN_CODE_GUARD || '').toLowerCase() === 'off') return;

  const payload: HookPayload = JSON.parse(input.replace(/^﻿/, ''));

  if (CLEAN_CODE_SKILL.test(invokedSkillNameOf(payload))) appendSkillEvent(payload, 'skillInvoked');
  else recordWrite(payload);
}

function recordWrite(payload: HookPayload): void {
  if (!payload.session_id) return;

  const toolInput = payload.tool_input || {};
  const filePath = toolInput.file_path || toolInput.notebook_path || '';
  const toolName = payload.tool_name || '';
  if (!commentMarkerFor(filePath)) return;

  const writtenLineCount = newContentOf(toolName, toolInput)
    .flatMap(content => content.split('\n'))
    .filter(line => line.trim() !== '')
    .length;
  if (writtenLineCount === 0) return;

  const entry = { t: Date.now(), agent: payload.agent_id || null, file: filePath, lines: writtenLineCount };
  fs.mkdirSync(stateDirectory(), { recursive: true });
  fs.appendFileSync(stateFileFor(payload.session_id, payload.agent_id), JSON.stringify(entry) + '\n');
}

if (import.meta.main) {
  let input = '';
  process.stdin.on('data', chunk => { input += chunk; });
  process.stdin.on('end', () => {
    try { recordHookEvent(input); } catch (error) { /* never block on a tracker bug */ }
    process.exit(0);
  });
}

export { stateDirectory, stateFileFor, skillStateFileFor, appendSkillEvent, skillEventsOf };
