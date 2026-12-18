import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { removeOldPaths } from './old-files.ts';

const DAY_MS = 24 * 60 * 60 * 1000;

test('a path that cannot be read is returned as a failure and the other old paths are still removed', () => {
  const testFolder = fs.mkdtempSync(path.join(os.tmpdir(), 'old-files-'));
  const [oldPath, recentPath, missingPath] = ['old', 'recent', 'missing'].map(name => path.join(testFolder, name));
  fs.mkdirSync(oldPath);
  fs.mkdirSync(recentPath);
  const longAgo = new Date(Date.now() - 8 * DAY_MS);
  fs.utimesSync(oldPath, longAgo, longAgo);

  const failures = removeOldPaths([path.join(testFolder, 'bad\0name'), missingPath, oldPath, recentPath], Date.now() - 7 * DAY_MS);

  assert.equal(failures.length, 1);
  assert.deepEqual(fs.readdirSync(testFolder), ['recent']);
});
