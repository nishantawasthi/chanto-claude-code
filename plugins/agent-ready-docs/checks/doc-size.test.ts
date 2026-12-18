import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { MAX_DOC_BYTES, isProjectDoc, oversizeReason, oversizedDocsIn } from './doc-size.ts';

function makeDocsFolder(): string {
  const docsFolder = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'doc-size-')), 'docs');
  fs.mkdirSync(path.join(docsFolder, 'sources'), { recursive: true });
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

test('records in sources and history, and files outside docs, are skipped', () => {
  const docsFolder = makeDocsFolder();
  const sourcePath = path.join(docsFolder, 'sources', 'mail.md');
  assert.strictEqual(isProjectDoc(path.join(docsFolder, 'history', 'audit.md')), false);
  const outsidePath = path.join(path.dirname(docsFolder), 'notes.md');
  assert.strictEqual(isProjectDoc(sourcePath), false);
  assert.strictEqual(isProjectDoc(outsidePath), false);
  assert.strictEqual(isProjectDoc(path.join(docsFolder, 'plans', 'plan.md')), true);
});

test('a scan lists every oversized doc in the folder, nested ones too', () => {
  const docsFolder = makeDocsFolder();
  fs.mkdirSync(path.join(docsFolder, 'plans'));
  fs.writeFileSync(path.join(docsFolder, 'plans', 'big.md'), textOfBytes(MAX_DOC_BYTES + 1));
  fs.writeFileSync(path.join(docsFolder, 'small.md'), textOfBytes(10));
  fs.writeFileSync(path.join(docsFolder, 'sources', 'big-source.md'), textOfBytes(MAX_DOC_BYTES + 1));
  const reasons = oversizedDocsIn(docsFolder);
  assert.strictEqual(reasons.length, 1);
  assert.match(reasons[0], /big\.md/);
});
