import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { MAX_DOC_BYTES, oversizeReason } from './doc-size.ts';

function makeDocsFolder(): string {
  const docsFolder = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'doc-size-')), 'docs');
  fs.mkdirSync(docsFolder);
  return docsFolder;
}

const textOfBytes = (byteCount: number, firstLine = '# Title') => firstLine + '\n' + 'a'.repeat(byteCount - firstLine.length - 1);

test('a doc one byte past the limit gets a reason that names its size and the split', () => {
  const docPath = path.join(makeDocsFolder(), 'open-work.md');
  fs.writeFileSync(docPath, textOfBytes(MAX_DOC_BYTES + 1));
  const reason = oversizeReason(docPath) ?? '';
  assert.match(reason, /50 KB/);
  assert.match(reason, /folder of the same name/);
});

test('a doc at the limit may stay one file', () => {
  const docPath = path.join(makeDocsFolder(), 'decisions.md');
  fs.writeFileSync(docPath, textOfBytes(MAX_DOC_BYTES));
  assert.strictEqual(oversizeReason(docPath), null);
});

test('a doc marked one-file in its first lines may stay whole', () => {
  const docPath = path.join(makeDocsFolder(), 'how-it-works.md');
  fs.writeFileSync(docPath, '# How it works\n<!-- one-file: a page is built from it -->\n' + 'a'.repeat(MAX_DOC_BYTES));
  assert.strictEqual(oversizeReason(docPath), null);
});
