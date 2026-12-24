import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { isProjectDoc, isProjectDocOrReadme, markdownFilesIn } from './doc-files.ts';

const REPO_FOLDER = path.join(os.tmpdir(), 'some-repo');

const PLACES = [
  { place: 'a plan in docs', segments: ['docs', 'plans', 'plan.md'], isDoc: true, isChecked: true },
  { place: 'the README of docs', segments: ['docs', 'README.md'], isDoc: true, isChecked: true },
  { place: 'the README of the repo', segments: ['README.md'], isDoc: false, isChecked: true },
  { place: 'a kept source', segments: ['docs', 'sources', 'mail.md'], isDoc: false, isChecked: false },
  { place: 'a README beside kept sources', segments: ['docs', 'sources', 'README.md'], isDoc: false, isChecked: false },
  { place: 'a finished audit', segments: ['docs', 'history', 'audit.md'], isDoc: false, isChecked: false },
  { place: 'a note outside docs', segments: ['notes.md'], isDoc: false, isChecked: false },
  { place: 'a file in docs that is not Markdown', segments: ['docs', 'schema.sql'], isDoc: false, isChecked: false },
];

for (const { place, segments, isDoc, isChecked } of PLACES) {
  test(`${place} is ${isDoc ? '' : 'not '}a project doc and its paragraphs are ${isChecked ? '' : 'not '}checked`, () => {
    const filePath = path.join(REPO_FOLDER, ...segments);

    assert.strictEqual(isProjectDoc(filePath), isDoc);
    assert.strictEqual(isProjectDocOrReadme(filePath), isChecked);
  });
}

test('Markdown files are found in nested folders and by their own path, installed packages left out', () => {
  const repoFolder = fs.mkdtempSync(path.join(os.tmpdir(), 'doc-files-'));
  const planPath = path.join(repoFolder, 'docs', 'plans', 'plan.md');
  const readmePath = path.join(repoFolder, 'README.md');
  const packageReadmePath = path.join(repoFolder, 'docs', 'node_modules', 'some-package', 'README.md');

  for (const filePath of [planPath, readmePath, packageReadmePath, path.join(repoFolder, 'docs', 'picture.svg')]) {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, '# Title\n');
  }

  assert.deepStrictEqual(markdownFilesIn([path.join(repoFolder, 'docs'), readmePath]), [planPath, readmePath]);
});
