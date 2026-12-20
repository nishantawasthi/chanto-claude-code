import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const HOOK_PATH = path.join(import.meta.dirname, 'note-whole-read.ts');
const WHOLE_READ_CODE = "const plan = await file('docs/plan.md').text();";

type HookRun = { status: number | null, stdout: string, dataFolder: string };

function runHook(input: string): HookRun {
  const dataFolder = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'context-guard-note-')), 'data');
  const hookRun = spawnSync('node', [HOOK_PATH], { input, encoding: 'utf8', env: { ...process.env, CLAUDE_PLUGIN_DATA: dataFolder } });

  return { status: hookRun.status, stdout: hookRun.stdout, dataFolder };
}

function scriptPayload(code: string, agentFields: Record<string, string> = { agent_id: 'agent-under-test', agent_type: 'coder' }): string {
  return JSON.stringify({ session_id: 'session-under-test', tool_use_id: 'toolu_01', hook_event_name: 'PreToolUse', tool_name: 'REPL', tool_input: { code }, ...agentFields });
}

test('an agent script that reads a whole file gets the note and a note line in the caps log', () => {
  const hookRun = runHook(scriptPayload(WHOLE_READ_CODE));
  const noteEntry = JSON.parse(fs.readFileSync(path.join(hookRun.dataFolder, 'caps.jsonl'), 'utf8'));

  assert.match(JSON.parse(hookRun.stdout).hookSpecificOutput.additionalContext, /file\(path\)\.slice\(offset, limit\)/);
  assert.strictEqual(JSON.parse(hookRun.stdout).hookSpecificOutput.permissionDecision, undefined);
  assert.deepStrictEqual({ ...noteEntry, time: 'any' }, {
    time: 'any', sessionId: 'session-under-test', toolUseId: 'toolu_01', scope: 'agent', kind: 'note', charactersBefore: 0, charactersAfter: 0,
  });
});

const quietInputs: [string, string][] = [
  ['an agent script that reads a slice', scriptPayload("const part = await file('docs/plan.md').slice(1, 40);")],
  ['a main session script that reads a whole file', scriptPayload(WHOLE_READ_CODE, {})],
  ['input that is not JSON', '{"tool_name": "REPL", tool_input'],
];

for (const [label, input] of quietInputs) {
  test(`${label} gets no note and exits 0`, () => {
    const hookRun = runHook(input);

    assert.strictEqual(hookRun.status, 0);
    assert.strictEqual(hookRun.stdout, '');
    assert.ok(!fs.existsSync(path.join(hookRun.dataFolder, 'caps.jsonl')));
  });
}
