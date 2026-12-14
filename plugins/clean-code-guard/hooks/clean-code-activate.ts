#!/usr/bin/env node
// SessionStart and SubagentStart inject the brief (SESSION-BRIEF.md, falling back to SKILL.md).
// UserPromptSubmit injects a short reminder until the brief or the skill has reached the session.
// Bypass for one session: CLEAN_CODE_GUARD=off claude
// Claude Code fills in ${CLAUDE_PLUGIN_ROOT} only in a skill it loads itself, so this hook fills it in the brief.

import fs from 'fs';
import path from 'path';
import { stateFileFor, skillStateFileFor, appendSkillEvent, skillEventsOf } from './clean-code-track.ts';
import type { HookPayload } from './clean-code-shared.ts';

const pluginRoot = path.join(import.meta.dirname, '..');
const skillDirectory = path.join(pluginRoot, 'skills', 'clean-code');
const briefPath = path.join(skillDirectory, 'SESSION-BRIEF.md');
const skillPath = path.join(skillDirectory, 'SKILL.md');
const PLUGIN_ROOT_WITH_TAIL = /\$\{CLAUDE_PLUGIN_ROOT\}([^\s`"']*)/g;
const BANNER = 'CLEAN-CODE ACTIVE: rules below apply to every line of code written or edited in this session.\n\n';
// These agents read, search or judge and write no code, so the brief would only fill their context.
// A listed agent that writes code anyway is asked for the skill once, like any agent without the brief.
const AGENT_TYPES_WITHOUT_CODE = new Set(['Explore', 'Plan', 'claude-code-guide', 'statusline-setup', 'researcher', 'ui-reviewer', 'web-fetch']);
const FRESH_SESSION_SOURCES = new Set(['startup', 'clear']);
// Compaction can drop the skill text from context, so the guard asks for it again before more code is written.
const SKILL_RELOAD_SOURCES = new Set([...FRESH_SESSION_SOURCES, 'compact']);

const REMINDER =
  'CLEAN-CODE ACTIVE: before writing or editing code, invoke the `clean-code-guard:clean-code` skill (Skill tool) unless you ' +
  'already invoked it in this session; the guard denies code writes until then. Names say what the value holds; code reads in paragraphs of 1 to 6 statements ' +
  'separated by one blank line; comments are a whitelist (why / external-bug workaround+link / spec ref / tool ' +
  'directive / contract docstring). Hooks deny writes with shape names, statement walls, or slop ' +
  'comments: on rejection fix the code, never reword to slip past.';

function pathUnderPluginRoot(_placeholder: string, tail: string): string {
  return path.join(pluginRoot, tail);
}

function briefText() {
  for (const file of [briefPath, skillPath]) {
    try {
      return fs.readFileSync(file, 'utf8').replace(/^---[\s\S]*?---\s*/, '').replaceAll(PLUGIN_ROOT_WITH_TAIL, pathUnderPluginRoot);
    } catch (error) {
      continue;
    }
  }
  return REMINDER;
}

function clearReviewState(payload: HookPayload): void {
  if (!payload.session_id || !FRESH_SESSION_SOURCES.has(payload.source || '')) return;
  fs.rmSync(stateFileFor(payload.session_id), { force: true });
}

function clearSkillState(payload: HookPayload): void {
  if (!payload.session_id || !SKILL_RELOAD_SOURCES.has(payload.source || '')) return;
  fs.rmSync(skillStateFileFor(payload.session_id), { force: true });
}

function recordBriefInjected(payload: HookPayload): void {
  if (!payload.session_id) return;

  try {
    appendSkillEvent(payload, 'briefInjected');
  } catch (error) {
    /* the brief still reaches the agent; unrecorded, it only costs one skill request or reminder */
  }
}

function hasRulesInContext(payload: HookPayload): boolean {
  if (!payload.session_id) return false;

  const eventNames = skillEventsOf(payload);
  return eventNames.includes('skillInvoked') || eventNames.includes('briefInjected');
}

function activationOutputFor(payload: HookPayload): string {
  const event = payload.hook_event_name || 'SessionStart';

  if (event === 'UserPromptSubmit') {
    if (hasRulesInContext(payload)) return '';
    return JSON.stringify({ hookSpecificOutput: { hookEventName: event, additionalContext: REMINDER } });
  }

  if (event === 'SubagentStart') {
    if (AGENT_TYPES_WITHOUT_CODE.has(payload.agent_type || '')) return '';

    recordBriefInjected(payload);
    return JSON.stringify({ hookSpecificOutput: { hookEventName: event, additionalContext: BANNER + briefText() } });
  }

  clearReviewState(payload);
  clearSkillState(payload);
  recordBriefInjected(payload);

  return BANNER + briefText();
}

let input = '';
process.stdin.on('data', chunk => { input += chunk; });
process.stdin.on('end', () => {
  if ((process.env.CLEAN_CODE_GUARD || '').toLowerCase() === 'off') process.exit(0);

  let payload: HookPayload = {};
  try { payload = JSON.parse(input.replace(/^﻿/, '')); } catch (error) { /* SessionStart output needs no payload */ }

  try {
    process.stdout.write(activationOutputFor(payload));
  } catch (error) {
    process.stdout.write(BANNER + REMINDER);
  }
  process.exit(0);
});
