import test from 'node:test';
import assert from 'node:assert';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { MAX_DOC_BYTES } from '../checks/doc-size.ts';

const HOOK_PATH = path.join(import.meta.dirname, 'check-docs.ts');
const LONG_PARAGRAPH = 'The board starts. It reads the files. It shows them. Then it waits.';
const OVERSIZED_DOC = `# Title\n\n${'a'.repeat(MAX_DOC_BYTES)}\n`;

function makeDoc(markdown: string): string {
  const docPath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'check-docs-')), 'docs', 'plan.md');
  fs.mkdirSync(path.dirname(docPath));
  fs.writeFileSync(docPath, markdown);

  return docPath;
}

function runHook(toolInput: object): string {
  const hookRun = spawnSync(process.execPath, [HOOK_PATH], { input: JSON.stringify({ tool_input: toolInput }), encoding: 'utf8' });
  assert.strictEqual(hookRun.status, 0, hookRun.stderr);

  return hookRun.stdout;
}

const scan = (scannedPath: string) => spawnSync(process.execPath, [HOOK_PATH, '--scan', scannedPath], { encoding: 'utf8' });

const BLOCKED_WRITES = [
  { write: 'a Write', markdown: LONG_PARAGRAPH, toolInput: { content: LONG_PARAGRAPH }, reason: /line 1 \(4 sentences\)/ },
  { write: 'an Edit', markdown: LONG_PARAGRAPH, toolInput: { old_string: 'Later', new_string: 'Then it waits.' }, reason: /line 1 \(4 sentences\)/ },
  { write: 'a MultiEdit', markdown: LONG_PARAGRAPH, toolInput: { edits: [{ old_string: 'Later', new_string: 'Then it waits.' }] }, reason: /line 1 \(4 sentences\)/ },
  { write: 'a Write with Windows line ends', markdown: `# Title\r\n\r\n${LONG_PARAGRAPH}\r\n`, toolInput: { content: `# Title\n\n${LONG_PARAGRAPH}\n` }, reason: /line 3 \(4 sentences\)/ },
  { write: 'a Write past the size limit', markdown: OVERSIZED_DOC, toolInput: { content: OVERSIZED_DOC }, reason: /50 KB/ },
];

for (const { write, markdown, toolInput, reason } of BLOCKED_WRITES) {
  test(`${write} that breaks a doc rule is sent back with the reason`, () => {
    const blockAnswer = JSON.parse(runHook({ file_path: makeDoc(markdown), ...toolInput }));

    assert.strictEqual(blockAnswer.decision, 'block');
    assert.match(blockAnswer.reason, reason);
  });
}

test('an edit beside an old long paragraph passes', () => {
  const docPath = makeDoc(`${LONG_PARAGRAPH}\n\nA new line.\n`);

  assert.strictEqual(runHook({ file_path: docPath, old_string: 'An old line.', new_string: 'A new line.' }), '');
});

test('a scan lists every doc that breaks a rule and exits with 1', () => {
  const docsFolder = path.dirname(makeDoc(LONG_PARAGRAPH));
  fs.writeFileSync(path.join(docsFolder, 'big.md'), OVERSIZED_DOC);
  fs.writeFileSync(path.join(docsFolder, 'short.md'), 'One line.\n');

  const { status, stdout } = scan(docsFolder);

  assert.strictEqual(status, 1);
  assert.match(stdout, /plan\.md has a paragraph/);
  assert.match(stdout, /big\.md is 50 KB/);
  assert.doesNotMatch(stdout, /short\.md/);
});

test('a scan of docs that hold to the rules prints nothing and exits with 0', () => {
  const { status, stdout } = scan(makeDoc('One line.\n'));

  assert.deepStrictEqual({ status, stdout }, { status: 0, stdout: '' });
});
