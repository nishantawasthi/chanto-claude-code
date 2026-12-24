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

function runHook(filePath: string, originalFile?: string | null): string {
  const hookPayload = { tool_input: { file_path: filePath }, tool_response: { originalFile } };
  const hookRun = spawnSync(process.execPath, [HOOK_PATH], { input: JSON.stringify(hookPayload), encoding: 'utf8' });
  assert.strictEqual(hookRun.status, 0, hookRun.stderr);

  return hookRun.stdout;
}

const scan = (scannedPath: string) => spawnSync(process.execPath, [HOOK_PATH, '--scan', scannedPath], { encoding: 'utf8' });

const BLOCKED_WRITES = [
  { write: 'a new file', markdown: LONG_PARAGRAPH, originalFile: null, reason: /line 1 \(4 sentences\)/ },
  { write: 'an edit', markdown: LONG_PARAGRAPH, originalFile: LONG_PARAGRAPH.replace('Then', 'Later'), reason: /line 1 \(4 sentences\)/ },
  { write: 'a write with Windows line ends', markdown: `# Title\r\n\r\n${LONG_PARAGRAPH}\r\n`, originalFile: '# Title\r\n', reason: /line 3 \(4 sentences\)/ },
  { write: 'a write past the size limit', markdown: OVERSIZED_DOC, originalFile: null, reason: /50 KB/ },
];

for (const { write, markdown, originalFile, reason } of BLOCKED_WRITES) {
  test(`${write} that breaks a doc rule is sent back with the reason`, () => {
    const blockAnswer = JSON.parse(runHook(makeDoc(markdown), originalFile));

    assert.strictEqual(blockAnswer.decision, 'block');
    assert.match(blockAnswer.reason, reason);
  });
}

const PASSING_WRITES = [
  { write: 'a whole file written again with its old long paragraph', originalFile: `${LONG_PARAGRAPH}\r\n\r\nAn old line.\r\n` },
  { write: 'a write whose old text Claude Code did not send', originalFile: undefined },
];

for (const { write, originalFile } of PASSING_WRITES) {
  test(`${write} passes`, () => {
    assert.strictEqual(runHook(makeDoc(`${LONG_PARAGRAPH}\n\nA new line.\n`), originalFile), '');
  });
}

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

test('a scan of a path that does not exist says so', () => {
  const missingFolder = path.join(path.dirname(makeDoc('One line.\n')), 'missing');
  const { status, stderr } = scan(missingFolder);

  assert.strictEqual(status, 1);
  assert.match(stderr, /^Nothing to scan: .*missing does not exist/);
});
