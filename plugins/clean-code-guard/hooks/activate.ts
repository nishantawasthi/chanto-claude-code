#!/usr/bin/env node

import fs from 'fs';
import path from 'path';
import { stateFileFor, skillStateFileFor, appendSkillEvent, skillEventsOf } from './track.ts';
import type { HookPayload } from './hook-input.ts';

const pluginRoot = path.join(import.meta.dirname, '..');
const briefPath = path.join(pluginRoot, 'skills', 'clean-code', 'SESSION-BRIEF.md');
// Claude Code fills in ${CLAUDE_PLUGIN_ROOT} only in a skill it loads itself, so this hook fills it in the brief.
const PLUGIN_ROOT_WITH_TAIL = /\$\{CLAUDE_PLUGIN_ROOT\}([^\s`"']*)/g;
const BANNER = 'CLEAN-CODE ACTIVE: rules below apply to every line of code written or edited in this session.\n\n';
// These agents read, search or judge and write no code, so the brief would only fill their context.
const AGENT_TYPES_WITHOUT_CODE = new Set(['Explore', 'Plan', 'claude-code-guide', 'statusline-setup', 'researcher', 'ui-reviewer', 'web-fetch']);
const FRESH_SESSION_SOURCES = new Set(['startup', 'clear']);
// Compaction can drop the skill text from context, so the guard asks for it again before more code is written.
const SKILL_RELOAD_SOURCES = new Set([...FRESH_SESSION_SOURCES, 'compact']);

const REMINDER =
  'CLEAN-CODE ACTIVE: before writing or editing code, invoke the `clean-code-guard:clean-code` skill (Skill tool) unless you ' +
  'already invoked it in this session; the guard denies code writes until then. Names say what the value holds; code reads in paragraphs of 1 to 6 statements ' +
  'separated by one blank line; comments are a last resort: one-line why no name can carry / outside-bug ' +
  'workaround+link / tool directive / one-sentence contract docstring. Hooks deny writes with shape names, statement walls, or slop ' +
  'comments: on rejection fix the code, never reword to slip past.';

function pathUnderPluginRoot(_placeholder: string, tail: string): string {
  return path.join(pluginRoot, tail);
}

function briefText(): string {
  return fs.readFileSync(briefPath, 'utf8').replace(/^---[\s\S]*?---\s*/, '').replaceAll(PLUGIN_ROOT_WITH_TAIL, pathUnderPluginRoot);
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

/** Plain text at session start; every other event takes its context as JSON. */
function contextOutputFor(payload: HookPayload, context: string): string {
  const event = payload.hook_event_name || 'SessionStart';
  if (event !== 'UserPromptSubmit' && event !== 'SubagentStart') return context;

  return JSON.stringify({ hookSpecificOutput: { hookEventName: event, additionalContext: context } });
}

function activationOutputFor(payload: HookPayload): string {
  if (payload.hook_event_name === 'UserPromptSubmit') return hasRulesInContext(payload) ? '' : contextOutputFor(payload, REMINDER);

  if (payload.hook_event_name === 'SubagentStart') {
    if (AGENT_TYPES_WITHOUT_CODE.has(payload.agent_type || '')) return '';
  } else {
    clearReviewState(payload);
    clearSkillState(payload);
  }

  const activationOutput = contextOutputFor(payload, BANNER + briefText());
  recordBriefInjected(payload);
  return activationOutput;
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
    process.stderr.write(`clean-code-guard: the brief was not given, only a reminder: ${error}\n`);
    process.stdout.write(contextOutputFor(payload, REMINDER));
  }
  process.exit(0);
});
