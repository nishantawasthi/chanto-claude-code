#!/usr/bin/env node
// Self-check for track.ts, review.ts and the guard's skill-invoked check. Run: node review.test.ts

import assert from 'assert';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawnSync } from 'child_process';

const stateDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'clean-code-review-'));
const sessionId = 'session-under-test';
const stateFile = path.join(stateDirectory, `${sessionId}.jsonl`);

function runHook(script: string, payload: Record<string, unknown>, env: Record<string, string> = {}) {
  const hookRun = spawnSync('node', [path.join(import.meta.dirname, script)], {
    input: JSON.stringify({ session_id: sessionId, ...payload }),
    encoding: 'utf8',
    env: { ...process.env, CLEAN_CODE_GUARD: '', CLEAN_CODE_STATE_DIR: stateDirectory, ...env },
  });
  assert.strictEqual(hookRun.status, 0, hookRun.stderr);
  return hookRun.stdout ? JSON.parse(hookRun.stdout) : null;
}

const codeLines = (count: number) => Array.from({ length: count }, (_, index) => `const total${index} = ${index};`).join('\n');
const trackWrite = (filePath: string, lineCount: number, agentId?: string) => runHook('track.ts', {
  hook_event_name: 'PostToolUse', tool_name: 'Write', agent_id: agentId, tool_input: { file_path: filePath, content: codeLines(lineCount) },
});
const stop = (extraPayload: Record<string, unknown> = {}, env: Record<string, string> = {}) => runHook('review.ts', { hook_event_name: 'Stop', cwd: '/repo', ...extraPayload }, env);
const subagentStop = (agentId: string) => runHook('review.ts', { hook_event_name: 'SubagentStop', agent_id: agentId });

function stopAfter45Lines(reviewLines: string) {
  const session = { session_id: `review-lines-${reviewLines}` };
  runHook('track.ts', { ...session, hook_event_name: 'PostToolUse', tool_name: 'Write', tool_input: { file_path: '/repo/src/billing.ts', content: codeLines(45) } });
  return stop(session, { CLEAN_CODE_REVIEW_LINES: reviewLines });
}

assert.strictEqual(stopAfter45Lines('60'), null, 'a stop below the line count in the environment passes');
runHook('track.ts', { session_id: 'short-write', hook_event_name: 'PostToolUse', tool_name: 'Write', tool_input: { file_path: '/repo/src/billing.ts', content: codeLines(5) } });
const shortStop = stop({ session_id: 'short-write' }, { CLEAN_CODE_REVIEW_LINES: 'many' });
assert.strictEqual(shortStop.decision, undefined, 'a stop after a short write is not blocked');
assert.ok(shortStop.systemMessage.includes('many'), 'a stop that passes also names the line count it did not use');

assert.strictEqual(stopAfter45Lines('45').systemMessage, undefined, 'a usable line count needs no message');
for (const badLineCount of ['0', 'many', '2.5']) {
  const { decision, systemMessage } = stopAfter45Lines(badLineCount);
  assert.strictEqual(decision, 'block', 'a line count that is no whole number above 0 falls back to the default');
  assert.ok(systemMessage.includes(badLineCount), 'the stop names the line count it did not use');
}

trackWrite('/repo/src/billing.ts', 30);
trackWrite('/repo/src/summary.tsx', 20);
trackWrite('/repo/README.md', 200);
const firstStop = stop();
assert.strictEqual(firstStop.decision, 'block', 'first stop after 50 code lines blocks');
assert.ok(firstStop.reason.includes('50 new lines in 2 files'), firstStop.reason);
assert.ok(firstStop.reason.includes(`${path.join('src', 'billing.ts')} (30)`), 'paths are shown relative to cwd');
assert.ok(!firstStop.reason.includes('README'), 'markdown writes are not counted');
assert.ok(firstStop.reason.includes('--scan "/repo/src/billing.ts" "/repo/src/summary.tsx"'), 'the stop asks for a scan of the files written');
assert.ok(firstStop.reason.includes(`node "${path.join(import.meta.dirname, 'guard.ts')}" --scan`), 'the scan runs the guard from the plugin folder');
assert.ok(!/re-read|typecheck|tests/i.test(firstStop.reason), 'the stop asks for no re-read and no rerun of the checks');
assert.ok(firstStop.reason.includes('do not repeat it'), 'the main session is asked not to repeat a reply the user has read');
assert.ok(!firstStop.reason.includes('complete report to the caller'), 'the main session is not asked for its report again');
assert.strictEqual(stop(), null, 'second stop is allowed');
assert.ok(!fs.existsSync(stateFile), 'state file is removed once the turn finishes');
assert.strictEqual(stop(), null, 'third stop without state is allowed');

trackWrite('/repo/src/small.ts', 10);
assert.strictEqual(stop(), null, 'under the threshold no review is requested');
assert.ok(!fs.existsSync(stateFile));

runHook('track.ts', { hook_event_name: 'PostToolUse', tool_name: 'Write', tool_input: { path: '/repo/src/ledger.ts', content: codeLines(45) } });
assert.strictEqual(stop()?.decision, 'block', 'a write whose file is named by path counts, as it does for the guard');
assert.strictEqual(stop(), null);

const agentStateFile = (agentId: string) => path.join(stateDirectory, `${sessionId}.${agentId}.jsonl`);
const eventsIn = (filePath: string) => fs.readFileSync(filePath, 'utf8').trim().split('\n').map(line => JSON.parse(line).event);

trackWrite('/repo/src/agent-a.ts', 45, 'agent-a');
trackWrite('/repo/src/agent-b.ts', 10, 'agent-b');
const subagentReview = subagentStop('agent-a');
assert.strictEqual(subagentReview.decision, 'block', 'subagent with 45 lines is reviewed');
assert.ok(subagentReview.reason.includes('complete report to the caller'), 'a subagent is asked for its report again');
assert.strictEqual(subagentStop('agent-b'), null, 'a small subagent is not reviewed');
assert.ok(!fs.existsSync(agentStateFile('agent-b')), 'a subagent stop that is let through removes its own file');
trackWrite('/repo/src/main.ts', 35);
assert.strictEqual(stop(), null, 'subagent writes do not count toward the lead review');
assert.ok(!fs.existsSync(stateFile), "the lead stop removes the lead's file");
assert.ok(eventsIn(agentStateFile('agent-a')).includes('reviewRequested'), "the lead stop keeps the subagent's file and marker");
assert.strictEqual(subagentStop('agent-a'), null, 'subagent is reviewed once per run');
assert.ok(!fs.existsSync(agentStateFile('agent-a')), 'the stop after a block removes the subagent file');
trackWrite('/repo/src/agent-a.ts', 45, 'agent-a');
assert.strictEqual(subagentStop('agent-a').decision, 'block', 'a resumed agent with the same id is reviewed again');
assert.strictEqual(subagentStop('agent-a'), null);

trackWrite('/repo/src/agent-c.ts', 30, 'agent-c');
trackWrite('/repo/src/main.ts', 45);
const leadStop = stop();
assert.strictEqual(leadStop.decision, 'block', 'the lead reviews its own lines');
assert.ok(leadStop.reason.includes('45 new lines') && !leadStop.reason.includes('agent-c.ts'), leadStop.reason);
assert.strictEqual(stop(), null);
trackWrite('/repo/src/agent-c.ts', 15, 'agent-c');
const stillWritingSubagentReview = subagentStop('agent-c');
assert.strictEqual(stillWritingSubagentReview.decision, 'block', 'a subagent still writing when the lead stopped is reviewed at its own stop');
assert.ok(stillWritingSubagentReview.reason.includes('agent-c.ts (45)'), 'writes before and after the lead stop are all kept');
assert.ok(!stillWritingSubagentReview.reason.includes('main.ts'), 'lead writes do not count for a subagent');
assert.strictEqual(subagentStop('agent-c'), null);

trackWrite('/repo/src/outer.ts', 45, 'agent-outer');
trackWrite('/repo/src/inner.ts', 45, 'agent-inner');
assert.strictEqual(subagentStop('agent-inner').decision, 'block', 'a nested agent is reviewed for its own lines');
assert.strictEqual(subagentStop('agent-inner'), null);
assert.ok(!fs.existsSync(agentStateFile('agent-inner')) && fs.existsSync(agentStateFile('agent-outer')), 'the nested stop keeps the outer file');
const outerReview = subagentStop('agent-outer');
assert.ok(outerReview.reason.includes('outer.ts (45)') && !outerReview.reason.includes('inner.ts'), outerReview.reason);
assert.strictEqual(subagentStop('agent-outer'), null);

const oldSessionEntries = [
  { t: Date.now(), agent: 'agent-old', file: '/repo/src/old-agent.ts', lines: 90 },
  { t: Date.now(), file: '/repo/src/old-unscoped.ts', lines: 90 },
];
fs.writeFileSync(stateFile, oldSessionEntries.map(entry => JSON.stringify(entry) + '\n').join(''));
assert.strictEqual(stop(), null, 'entries from before the per-scope split never block the lead');
assert.ok(!fs.existsSync(stateFile), 'the old session file is removed at the lead stop');

trackWrite('/repo/src/question.ts', 60);
assert.strictEqual(stop({ last_assistant_message: 'Which base branch should I use?' }), null, 'a question reaches the user');
assert.ok(fs.existsSync(stateFile), 'the review waits for the next turn');
assert.strictEqual(stop({ stop_hook_active: true }), null, 'stop_hook_active allows');
assert.ok(!fs.existsSync(stateFile));

trackWrite('/repo/src/off.ts', 60);
assert.strictEqual(stop({}, { CLEAN_CODE_GUARD: 'off' }), null);
fs.rmSync(stateFile);

const skillStateFile = path.join(stateDirectory, `${sessionId}.skill.jsonl`);
const forgetSkill = () => fs.rmSync(skillStateFile, { recursive: true, force: true });
const guardDenial = (extraPayload: Record<string, unknown> = {}, env: Record<string, string> = {}) => {
  const guardOutput = runHook('guard.ts', {
    hook_event_name: 'PreToolUse', tool_name: 'Write', tool_input: { file_path: '/repo/crm/billing.py', content: 'total_cents = 0\n' }, ...extraPayload,
  }, env);
  return guardOutput && guardOutput.hookSpecificOutput.permissionDecisionReason;
};
const writeTo = (filePath: string, content: string, extraPayload: Record<string, unknown> = {}) => guardDenial({ tool_input: { file_path: filePath, content }, ...extraPayload });
const invokeSkill = (skillName: string, agentId?: string) => runHook('track.ts', {
  hook_event_name: 'PostToolUse', tool_name: 'Skill', agent_id: agentId, tool_input: { skill: skillName },
});
const startSession = (source: string) => spawnSync('node', [path.join(import.meta.dirname, 'activate.ts')], {
  input: JSON.stringify({ session_id: sessionId, hook_event_name: 'SessionStart', source }),
  encoding: 'utf8',
  env: { ...process.env, CLEAN_CODE_GUARD: '', CLEAN_CODE_STATE_DIR: stateDirectory },
});
const startSubagent = (agentId: string, agentType = 'coder') => runHook('activate.ts', { hook_event_name: 'SubagentStart', agent_id: agentId, agent_type: agentType });
const promptReminder = () => runHook('activate.ts', { hook_event_name: 'UserPromptSubmit' });

assert.strictEqual(guardDenial({ session_id: undefined }), null, 'without a session id the skill check is skipped');
const firstDenial = guardDenial();
assert.ok(firstDenial && firstDenial.includes('Skill tool') && !firstDenial.includes('no Skill tool'), `code write before the skill is denied: ${firstDenial}`);
assert.ok(firstDenial.includes('clean-code-guard:clean-code'), 'the denial names the plugin skill');
assert.strictEqual(guardDenial({ tool_name: 'Edit', tool_input: { file_path: '/repo/crm/billing.py', old_string: 'a', new_string: 'total_cents = 0' } }).includes('Skill tool'), true, 'edits are denied too');
assert.strictEqual(writeTo('/repo/README.md', '# Billing'), null, 'markdown needs no skill');
assert.strictEqual(writeTo('/repo/package.json', '{}'), null, 'json needs no skill');
assert.strictEqual(writeTo('/repo/crm/migrations/0001_initial.py', 'operations = []'), null, 'migrations need no skill');

forgetSkill();
invokeSkill('project-docs');
assert.ok(guardDenial(), 'another skill does not count');
invokeSkill('clean-code');
assert.strictEqual(guardDenial(), null, 'code write after the skill is allowed');
assert.ok(writeTo('/repo/crm/billing.py', 'tmp = 1\n').includes('[names]'), 'content checks still run after the skill');
trackWrite('/repo/src/small.ts', 10);
assert.strictEqual(stop(), null);
assert.strictEqual(guardDenial(), null, 'the skill marker survives the end of a turn');

const invocationRecorders: [string, () => void][] = [
  ['directory-scoped skill name', () => invokeSkill('my-repo/tools:clean-code')],
  ['plugin skill name', () => invokeSkill('clean-code-guard:clean-code')],
  ['typed slash command', () => runHook('track.ts', { hook_event_name: 'UserPromptExpansion', command_name: 'clean-code' })],
];
for (const [label, recordInvocation] of invocationRecorders) {
  forgetSkill();
  recordInvocation();
  assert.strictEqual(guardDenial(), null, `${label} counts as invoked`);
}

assert.ok(guardDenial({ agent_id: 'agent-a' }).includes('no Skill tool'), 'a subagent is asked for the skill in its own scope');
assert.strictEqual(guardDenial({ agent_id: 'agent-a' }), null, 'a subagent is asked once, then let through');
invokeSkill('clean-code', 'agent-b');
assert.strictEqual(guardDenial({ agent_id: 'agent-b' }), null, 'a subagent that invoked the skill is never denied');
forgetSkill();
invokeSkill('clean-code', 'agent-b');
assert.ok(guardDenial(), 'a subagent invocation does not cover the main agent');

forgetSkill();
const subagentBrief = startSubagent('agent-c').hookSpecificOutput.additionalContext;
assert.ok(subagentBrief.includes('CLEAN-CODE ACTIVE'), 'a subagent start injects the brief');
assert.ok(subagentBrief.includes(path.join(import.meta.dirname, '..', 'skills', 'clean-code', 'tests.md')), 'the brief points to the skill files in the plugin folder');
assert.ok(!subagentBrief.includes('CLAUDE_PLUGIN_ROOT'), 'the brief carries no unfilled placeholder');
assert.strictEqual(guardDenial({ agent_id: 'agent-c' }), null, 'a subagent that received the brief is never denied');
assert.strictEqual(startSubagent('agent-explore', 'Explore'), null, 'an agent that writes no code gets no brief');
assert.ok(guardDenial({ agent_id: 'agent-explore' }).includes('no Skill tool'), 'an agent without the brief is asked for the skill once');
assert.strictEqual(guardDenial({ agent_id: 'agent-explore' }), null, 'then its writes are let through');
assert.ok(writeTo('/repo/crm/billing.py', 'tmp = 1\n', { agent_id: 'agent-c' }).includes('[names]'), 'content checks still run for a briefed subagent');
assert.ok(guardDenial({ agent_id: 'agent-d' }).includes('no Skill tool'), 'the brief covers only the subagent that received it');
assert.ok(guardDenial(), 'a subagent brief does not cover the main agent');

forgetSkill();
startSession('startup');
assert.ok(guardDenial(), 'the session brief does not replace the skill for the main agent');

forgetSkill();
assert.ok(promptReminder().hookSpecificOutput.additionalContext.includes('CLEAN-CODE ACTIVE'), 'a prompt gets the reminder before the rules reach the session');
invokeSkill('clean-code');
assert.strictEqual(promptReminder(), null, 'the reminder is skipped once the skill was invoked');
forgetSkill();
startSession('startup');
assert.strictEqual(promptReminder(), null, 'the reminder is skipped once the session brief was injected');
forgetSkill();
startSubagent('agent-c');
assert.ok(promptReminder(), 'a subagent brief does not silence the reminder of the main agent');

forgetSkill();
for (const attempt of [1, 2, 3]) assert.ok(guardDenial(), `main agent denial ${attempt}`);
assert.strictEqual(guardDenial(), null, 'denials are capped so an unrecorded invocation cannot lock the session');

forgetSkill();
invokeSkill('clean-code');
startSession('resume');
assert.strictEqual(guardDenial(), null, 'a resumed session keeps the marker');
assert.strictEqual(startSession('compact').status, 0);
assert.ok(guardDenial(), 'compaction asks for the skill again');
invokeSkill('clean-code');
startSession('clear');
assert.ok(guardDenial(), 'clear asks for the skill again');

forgetSkill();
assert.strictEqual(guardDenial({}, { CLEAN_CODE_GUARD: 'off' }), null, 'env bypass skips the skill check');
assert.strictEqual(guardDenial({}, { CLEAN_CODE_GUARD: 'comments' }), null, 'comments-only mode skips the skill check');
assert.ok(!fs.existsSync(skillStateFile), 'skipped checks record no denial');

const unusableStateDirectory = path.join(stateFile, 'not-a-directory');
fs.writeFileSync(stateFile, '');
assert.strictEqual(guardDenial({}, { CLEAN_CODE_STATE_DIR: unusableStateDirectory }), null, 'an unusable state directory fails open');
const unusableStateReason = guardDenial({ tool_input: { file_path: '/repo/crm/billing.py', content: 'tmp = 1\n' } }, { CLEAN_CODE_STATE_DIR: unusableStateDirectory });
assert.ok(unusableStateReason.includes('[names]'), 'content checks still run when the skill check fails');
assert.strictEqual(guardDenial({}, { CLEAN_CODE_STATE_DIR: path.join(stateDirectory, 'missing') }).includes('Skill tool'), true, 'a missing state directory is created by the first denial');
fs.mkdirSync(skillStateFile);
assert.strictEqual(guardDenial(), null, 'an unreadable skill state file fails open');

forgetSkill();
invokeSkill('clean-code');
const twoDaysAgo = new Date(Date.now() - 48 * 60 * 60 * 1000);
fs.utimesSync(skillStateFile, twoDaysAgo, twoDaysAgo);
trackWrite('/repo/src/small.ts', 10);
assert.strictEqual(stop(), null);
assert.ok(!fs.existsSync(skillStateFile), 'stale skill markers are removed with stale state files');

fs.rmSync(stateDirectory, { recursive: true, force: true });

const pluginDataDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'clean-code-plugin-data-'));
runHook('track.ts', { hook_event_name: 'PostToolUse', tool_name: 'Skill', tool_input: { skill: 'clean-code' } }, { CLEAN_CODE_STATE_DIR: '', CLAUDE_PLUGIN_DATA: pluginDataDirectory });
assert.ok(fs.existsSync(path.join(pluginDataDirectory, 'state', `${sessionId}.skill.jsonl`)), 'state goes to the plugin data folder when no state folder is set');
fs.rmSync(pluginDataDirectory, { recursive: true, force: true });

assert.strictEqual(spawnSync('node', [path.join(import.meta.dirname, 'review.ts')], { input: 'not json' }).status, 0, 'bad input exits 0');
console.log('ok: review hook cases pass');
