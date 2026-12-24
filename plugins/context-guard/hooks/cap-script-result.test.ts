import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const HOOK_PATH = path.join(import.meta.dirname, 'cap-script-result.ts');
const SESSION_ID = 'session-under-test';
const DAY_MS = 24 * 60 * 60 * 1000;

type HookRun = { status: number | null, stdout: string, dataFolder: string, configFolder: string };

const longText = (lineCount: number) => Array.from({ length: lineCount }, (_, index) => `line ${index + 1} of the script output`).join('\n');

function freshFolders(): { dataFolder: string, configFolder: string } {
  const testFolder = fs.mkdtempSync(path.join(os.tmpdir(), 'context-guard-'));
  return { dataFolder: path.join(testFolder, 'data'), configFolder: path.join(testFolder, 'config') };
}

function runHook(input: string, folders = freshFolders(), environment: Record<string, string> = {}, hookPath = HOOK_PATH): HookRun {
  const hookRun = spawnSync('node', [hookPath], {
    input,
    encoding: 'utf8',
    env: { ...process.env, CLAUDE_PLUGIN_DATA: folders.dataFolder, CLAUDE_CONFIG_DIR: folders.configFolder, ...environment },
  });

  return { status: hookRun.status, stdout: hookRun.stdout, ...folders };
}

function scriptPayload(toolResponse: Record<string, unknown>, toolUseId = 'toolu_01'): string {
  return JSON.stringify({
    session_id: SESSION_ID,
    tool_use_id: toolUseId,
    hook_event_name: 'PostToolUse',
    tool_name: 'REPL',
    tool_input: { code: toolResponse.code },
    tool_response: toolResponse,
  });
}

function agentScriptPayload(toolResponse: Record<string, unknown>): string {
  return JSON.stringify({ ...JSON.parse(scriptPayload(toolResponse)), agent_id: 'agent-under-test', agent_type: 'coder' });
}

function readLogLines(dataFolder: string, logName: string): string[] {
  return fs.readFileSync(path.join(dataFolder, logName), 'utf8').trim().split('\n');
}

const updatedOutputOf = (hookRun: HookRun): Record<string, unknown> => JSON.parse(hookRun.stdout).hookSpecificOutput.updatedToolOutput;

const brokenInputs: [string, string, string][] = [
  ['input that is not JSON', '{"session_id": "s", "tool_use_id": "t", tool_response', '- tool_use=- SyntaxError'],
  ['a script result that is not an object', JSON.stringify({ session_id: SESSION_ID, tool_use_id: 'toolu_01', tool_name: 'REPL', tool_response: longText(3000) }), `session=${SESSION_ID} tool_use=toolu_01 TypeError`],
  ['a script result with an unsafe session id', JSON.stringify({ session_id: '../up', tool_use_id: 'toolu_01', tool_name: 'REPL', tool_response: { result: longText(3000) } }), '- tool_use=toolu_01 TypeError'],
];

for (const [label, input, loggedEnd] of brokenInputs) {
  test(`${label} exits 0, prints nothing and logs the error without content`, () => {
    const hookRun = runHook(input);
    const [errorLine] = readLogLines(hookRun.dataFolder, 'errors.log');

    assert.strictEqual(hookRun.status, 0);
    assert.strictEqual(hookRun.stdout, '');
    assert.ok(errorLine.endsWith(loggedEnd), errorLine);
  });
}

test('a result that cannot be saved passes whole and logs the error with its ids', () => {
  const folders = freshFolders();
  fs.mkdirSync(path.join(folders.dataFolder), { recursive: true });
  fs.writeFileSync(path.join(folders.dataFolder, 'results'), 'a file where the results folder should be');
  const hookRun = runHook(scriptPayload({ code: 'x', result: longText(3000) }), folders);

  assert.strictEqual(hookRun.status, 0);
  assert.strictEqual(hookRun.stdout, '');
  assert.match(readLogLines(hookRun.dataFolder, 'errors.log')[0], / session=session-under-test tool_use=toolu_01 Error E(NOTDIR|EXIST)$/);
});

test('a capped result keeps every field and its type, and drops only uncutOutputNote', () => {
  const toolResponse = {
    code: 'return docs',
    result: longText(3000),
    stdout: 'one log line',
    stderr: '',
    toolsUsed: ['Read'],
    images: [{ path: 'shot.png' }],
    uncutOutputNote: 'Code Mode saved part of it',
  };
  const updatedOutput = updatedOutputOf(runHook(scriptPayload(toolResponse)));
  const typesOf = (fields: Record<string, unknown>) => Object.fromEntries(Object.entries(fields).map(([name, value]) => [name, Array.isArray(value) ? 'array' : typeof value]));
  const { uncutOutputNote: _droppedNote, ...keptFields } = toolResponse;

  assert.deepStrictEqual(typesOf(updatedOutput), typesOf(keptFields));
  assert.deepStrictEqual({ ...updatedOutput, result: keptFields.result }, keptFields);
  assert.ok(String(updatedOutput.result).length <= 8000);
});

test('a capped result is saved whole in the session folder and named in the marker', () => {
  const result = longText(3000);
  const hookRun = runHook(scriptPayload({ code: 'x', result }));
  const savedFilePath = path.join(hookRun.dataFolder, 'results', SESSION_ID, 'toolu_01.txt');

  assert.ok(fs.readFileSync(savedFilePath, 'utf8').includes(`\n${result}\n`));
  assert.ok(String(updatedOutputOf(hookRun).result).includes(JSON.stringify(savedFilePath)));
});

test('a script that reads a saved result back passes unchanged and is logged as a read-back', () => {
  const folders = freshFolders();
  const code = `file(${JSON.stringify(path.join(folders.dataFolder, 'results', SESSION_ID, 'toolu_01.txt'))}).slice(1, 9000)`;
  const hookRun = runHook(scriptPayload({ code, result: longText(3000) }), folders);

  assert.strictEqual(hookRun.stdout, '');
  assert.strictEqual(JSON.parse(readLogLines(hookRun.dataFolder, 'caps.jsonl')[0]).kind, 'read-back');
  assert.strictEqual(JSON.parse(readLogLines(hookRun.dataFolder, 'caps.jsonl')[0]).scope, 'main');
});

test('a script that reads a saved result through a variable, with no path in its code, passes unchanged and is logged as a read-back', () => {
  const savedText = `=== context-guard saved result, 30000 characters ===\n${longText(3000)}\n`;
  const hookRun = runHook(scriptPayload({ code: 'await file(saved).text()', result: savedText }));

  assert.strictEqual(hookRun.stdout, '');
  assert.strictEqual(JSON.parse(readLogLines(hookRun.dataFolder, 'caps.jsonl')[0]).kind, 'read-back');
  assert.strictEqual(JSON.parse(readLogLines(hookRun.dataFolder, 'caps.jsonl')[0]).scope, 'main');
  assert.ok(!fs.existsSync(path.join(hookRun.dataFolder, 'results')));
});

test('a script with the escape word passes unchanged and is logged as whole', () => {
  const hookRun = runHook(scriptPayload({ code: '// context-guard:whole\nreturn spec', result: longText(3000) }));

  assert.strictEqual(hookRun.stdout, '');
  assert.strictEqual(JSON.parse(readLogLines(hookRun.dataFolder, 'caps.jsonl')[0]).kind, 'whole');
  assert.strictEqual(JSON.parse(readLogLines(hookRun.dataFolder, 'caps.jsonl')[0]).scope, 'main');
});

test('a log line holds only the time, ids, scope, kind and sizes', () => {
  const hookRun = runHook(scriptPayload({ code: 'x', result: longText(3000) }));
  const capEntry = JSON.parse(readLogLines(hookRun.dataFolder, 'caps.jsonl')[0]);

  assert.deepStrictEqual(Object.keys(capEntry), ['time', 'sessionId', 'toolUseId', 'scope', 'kind', 'charactersBefore', 'charactersAfter']);
  assert.deepStrictEqual({ ...capEntry, time: 'any' }, {
    time: 'any', sessionId: SESSION_ID, toolUseId: 'toolu_01', scope: 'main', kind: 'cap', charactersBefore: longText(3000).length, charactersAfter: capEntry.charactersAfter,
  });
});

test('the session totals add up caps, characters kept out, read-backs and escape uses', () => {
  const folders = freshFolders();
  const cappedResults = [longText(3000), longText(4000)];
  const cappedLengths = cappedResults.map((result, index) => String(updatedOutputOf(runHook(scriptPayload({ code: 'x', result }, `toolu_cap${index}`), folders)).result).length);
  runHook(scriptPayload({ code: `rg error ${path.join(folders.dataFolder, 'results')}`, result: 'hit' }, 'toolu_read'), folders);
  runHook(scriptPayload({ code: 'context-guard:whole', result: 'spec' }, 'toolu_whole'), folders);

  const keptOut = cappedResults.reduce((total, result, index) => total + result.length - cappedLengths[index], 0);
  const totals = JSON.parse(fs.readFileSync(path.join(folders.configFolder, 'context-guard', `${SESSION_ID}.json`), 'utf8'));

  assert.deepStrictEqual({ ...totals, updatedAt: 'any' }, { sessionId: SESSION_ID, caps: 2, charactersKeptOut: keptOut, readBacks: 1, wholeUses: 1, updatedAt: 'any' });
});

test('saving a result deletes other session folders older than the days kept', () => {
  const folders = freshFolders();
  const resultsFolder = path.join(folders.dataFolder, 'results');
  const [oldFolder, recentFolder] = ['old-session', 'recent-session'].map(sessionId => path.join(resultsFolder, sessionId));
  for (const sessionFolder of [oldFolder, recentFolder]) fs.mkdirSync(sessionFolder, { recursive: true });
  const eightDaysAgo = new Date(Date.now() - 8 * DAY_MS);
  fs.utimesSync(oldFolder, eightDaysAgo, eightDaysAgo);

  runHook(scriptPayload({ code: 'x', result: longText(3000) }), folders);

  assert.deepStrictEqual(fs.readdirSync(resultsFolder).sort(), ['recent-session', SESSION_ID]);
});

test('a cap deletes other session totals older than the days kept', () => {
  const folders = freshFolders();
  const totalsFolder = path.join(folders.configFolder, 'context-guard');
  const [oldTotals, recentTotals] = ['old-session', 'recent-session'].map(sessionId => path.join(totalsFolder, `${sessionId}.json`));
  fs.mkdirSync(totalsFolder, { recursive: true });
  for (const totalsPath of [oldTotals, recentTotals]) fs.writeFileSync(totalsPath, '{}');
  const eightDaysAgo = new Date(Date.now() - 8 * DAY_MS);
  fs.utimesSync(oldTotals, eightDaysAgo, eightDaysAgo);

  runHook(scriptPayload({ code: 'x', result: longText(3000) }), folders);

  assert.deepStrictEqual(fs.readdirSync(totalsFolder).sort(), ['recent-session.json', `${SESSION_ID}.json`]);
});

test('the cap follows the default and the minimum in the plugin manifest', () => {
  const pluginCopy = fs.mkdtempSync(path.join(os.tmpdir(), 'context-guard-plugin-'));
  for (const name of ['hooks', 'cut', 'notes', 'store', 'package.json', '.claude-plugin']) {
    fs.cpSync(path.join(import.meta.dirname, '..', name), path.join(pluginCopy, name), { recursive: true });
  }

  const manifestPath = path.join(pluginCopy, '.claude-plugin', 'plugin.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  manifest.userConfig.cap_characters = { ...manifest.userConfig.cap_characters, default: 20000, min: 12000 };
  fs.writeFileSync(manifestPath, JSON.stringify(manifest));

  const cappedLengthWith = (settings: Record<string, string>) => String(updatedOutputOf(
    runHook(scriptPayload({ code: 'x', result: longText(3000) }), freshFolders(), settings, path.join(pluginCopy, 'hooks', 'cap-script-result.ts')),
  ).result).length;
  const [defaultLength, lengthBelowMinimum] = [cappedLengthWith({}), cappedLengthWith({ CLAUDE_PLUGIN_OPTION_CAP_CHARACTERS: '3000' })];
  fs.rmSync(pluginCopy, { recursive: true });

  assert.ok(defaultLength > 12000 && defaultLength <= 20000, String(defaultLength));
  assert.ok(lengthBelowMinimum > 8000 && lengthBelowMinimum <= 12000, String(lengthBelowMinimum));
});

test('the cap and minimum saving come from the plugin settings', () => {
  const settings = { CLAUDE_PLUGIN_OPTION_CAP_CHARACTERS: '20000', CLAUDE_PLUGIN_OPTION_MINIMUM_SAVING_CHARACTERS: '0' };
  const hookRun = runHook(scriptPayload({ code: 'x', result: longText(3000) }), freshFolders(), settings);

  assert.ok(String(updatedOutputOf(hookRun).result).length > 8000);
  assert.ok(String(updatedOutputOf(hookRun).result).length <= 20000);
});

const scopedCaps: [string, string, Record<string, string>, number, number][] = [
  ['a main session result is cut to the main cap', scriptPayload({ code: 'x', result: longText(3000) }), {}, 4000, 8000],
  ['an agent result is cut to the agent cap', agentScriptPayload({ code: 'x', result: longText(3000) }), {}, 2000, 4000],
];

for (const [label, input, settings, moreThanChars, atMostChars] of scopedCaps) {
  test(`${label}, between ${moreThanChars} and ${atMostChars} characters`, () => {
    const cappedLength = String(updatedOutputOf(runHook(input, freshFolders(), settings)).result).length;

    assert.ok(cappedLength > moreThanChars && cappedLength <= atMostChars, String(cappedLength));
  });
}

test('an agent cap set below 2,000 cuts the same as 2,000', () => {
  const cappedLengthAt = (agentCapChars: string) => String(updatedOutputOf(runHook(
    agentScriptPayload({ code: 'x', result: longText(3000) }), freshFolders(), { CLAUDE_PLUGIN_OPTION_AGENT_CAP_CHARACTERS: agentCapChars },
  )).result).length;

  assert.strictEqual(cappedLengthAt('500'), cappedLengthAt('2000'));
});

test('an agent cap is logged with the agent scope', () => {
  const hookRun = runHook(agentScriptPayload({ code: 'x', result: longText(3000) }));

  assert.strictEqual(JSON.parse(readLogLines(hookRun.dataFolder, 'caps.jsonl')[0]).scope, 'agent');
});

const WHOLE_READ_CODE = "const plan = await file('docs/plan.md').text();";
const WHOLE_READ_NOTE_PATTERN = /^context-guard: this script reads a whole file\./m;

test('an agent result that is cut, from a script that reads a whole file, ends with the note on its own line and logs a note', () => {
  const hookRun = runHook(agentScriptPayload({ code: WHOLE_READ_CODE, result: longText(3000) }));
  const [capEntry, noteEntry] = readLogLines(hookRun.dataFolder, 'caps.jsonl').map(line => JSON.parse(line));

  assert.match(String(updatedOutputOf(hookRun).result), /\ncontext-guard: this script reads a whole file\..*file\(path\)\.slice\(offset, limit\)/);
  assert.strictEqual(capEntry.kind, 'cap');
  assert.deepStrictEqual({ ...noteEntry, time: 'any' }, {
    time: 'any', sessionId: SESSION_ID, toolUseId: 'toolu_01', scope: 'agent', kind: 'note', charactersBefore: 0, charactersAfter: 0,
  });
});

test('the note counts in the characters left after the cut', () => {
  const hookRun = runHook(agentScriptPayload({ code: WHOLE_READ_CODE, result: longText(3000) }));
  const capEntry = JSON.parse(readLogLines(hookRun.dataFolder, 'caps.jsonl')[0]);

  assert.strictEqual(capEntry.charactersAfter, String(updatedOutputOf(hookRun).result).length);
});

const withoutNote: [string, string][] = [
  ['a main session script that reads a whole file', scriptPayload({ code: WHOLE_READ_CODE, result: longText(3000) })],
  ['an agent script that reads a slice', agentScriptPayload({ code: "const part = await file('docs/plan.md').slice(1, 40);", result: longText(3000) })],
  ['an agent script that reads a whole file and keeps only a summary', agentScriptPayload({ code: WHOLE_READ_CODE, result: longText(100) })],
];

for (const [label, input] of withoutNote) {
  test(`${label} gets no note and no note entry`, () => {
    const hookRun = runHook(input);
    const logged = fs.existsSync(path.join(hookRun.dataFolder, 'caps.jsonl')) ? readLogLines(hookRun.dataFolder, 'caps.jsonl').map(line => JSON.parse(line).kind) : [];

    assert.doesNotMatch(hookRun.stdout, WHOLE_READ_NOTE_PATTERN);
    assert.ok(!logged.includes('note'), String(logged));
  });
}

test('an agent script with the escape word that reads a whole file is logged as whole, with no note', () => {
  const hookRun = runHook(agentScriptPayload({ code: `// context-guard:whole\n${WHOLE_READ_CODE}`, result: longText(3000) }));
  const loggedEntries = readLogLines(hookRun.dataFolder, 'caps.jsonl').map(line => JSON.parse(line));

  assert.strictEqual(hookRun.stdout, '');
  assert.deepStrictEqual(loggedEntries.map(({ kind, scope }) => [kind, scope]), [['whole', 'agent']]);
});

const passedWhole: [string, string][] = [
  ['a result under the cap', scriptPayload({ code: 'x', result: longText(100) })],
  ['another tool', JSON.stringify({ session_id: SESSION_ID, tool_use_id: 'toolu_01', tool_name: 'Bash', tool_response: { stdout: longText(3000) } })],
];

for (const [label, input] of passedWhole) {
  test(`${label} passes whole with nothing logged`, () => {
    const hookRun = runHook(input);

    assert.strictEqual(hookRun.status, 0);
    assert.strictEqual(hookRun.stdout, '');
    assert.ok(!fs.existsSync(path.join(hookRun.dataFolder, 'caps.jsonl')));
  });
}
