import test, { after, before } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const pluginRoot = path.join(import.meta.dirname, '..');
let testFolder = '';

before(() => {
  testFolder = fs.mkdtempSync(path.join(os.tmpdir(), 'clean-code-activate-'));
  for (const name of ['hooks', 'checks', 'skills', 'package.json']) fs.cpSync(path.join(pluginRoot, name), path.join(testFolder, name), { recursive: true });
  fs.rmSync(path.join(testFolder, 'skills', 'clean-code', 'SESSION-BRIEF.md'));
});

after(() => fs.rmSync(testFolder, { recursive: true, force: true }));

function runHookWithoutBrief(script: string, hookPayload: Record<string, unknown>) {
  return spawnSync('node', [path.join(testFolder, 'hooks', script)], {
    input: JSON.stringify({ session_id: 'session-without-brief', ...hookPayload }),
    encoding: 'utf8',
    env: { ...process.env, CLEAN_CODE_GUARD: '', CLEAN_CODE_STATE_DIR: path.join(testFolder, 'state') },
  });
}

test('a subagent whose brief cannot be read gets the reminder, and the guard still asks it for the skill', () => {
  const agentId = 'agent-without-brief';
  const activation = runHookWithoutBrief('activate.ts', { hook_event_name: 'SubagentStart', agent_id: agentId, agent_type: 'coder' });
  const guardRun = runHookWithoutBrief('guard.ts', { agent_id: agentId, tool_name: 'Write', tool_input: { file_path: 'billing.py', content: 'total_cents = 0\n' } });

  assert.strictEqual(activation.status, 0);
  assert.match(JSON.parse(activation.stdout).hookSpecificOutput.additionalContext, /invoke the `clean-code-guard:clean-code` skill/);
  assert.match(activation.stderr, /SESSION-BRIEF\.md/);
  assert.match(guardRun.stdout, /has not been invoked/);
});

test('a session whose brief cannot be read gets the reminder as plain text and again with each prompt', () => {
  const activation = runHookWithoutBrief('activate.ts', { hook_event_name: 'SessionStart', source: 'startup' });
  const prompt = runHookWithoutBrief('activate.ts', { hook_event_name: 'UserPromptSubmit' });

  assert.match(activation.stdout, /^CLEAN-CODE ACTIVE[\s\S]*invoke the `clean-code-guard:clean-code` skill/);
  assert.match(prompt.stdout, /CLEAN-CODE ACTIVE/);
});
