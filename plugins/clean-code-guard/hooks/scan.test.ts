import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const guard = path.join(import.meta.dirname, 'guard.ts');
const scan = (filePath: string) => spawnSync('node', [guard, '--scan', filePath], { encoding: 'utf8' });

test('a scan of a file that cannot be read says so and exits 1', () => {
  const missingFile = path.join(os.tmpdir(), 'clean-code-scan-missing', 'billing.ts');
  const scanRun = scan(missingFile);

  assert.strictEqual(scanRun.status, 1);
  assert.ok(scanRun.stdout.includes(`${missingFile} [not scanned] ENOENT`), scanRun.stdout);
});

test('a scan of a file over 1 MB says that it was not scanned and exits 1', () => {
  const scanFolder = fs.mkdtempSync(path.join(os.tmpdir(), 'clean-code-scan-'));
  const largeFile = path.join(scanFolder, 'labels.ts');
  fs.writeFileSync(largeFile, 'const total = 1;\n'.repeat(100_000));

  const scanRun = scan(largeFile);
  fs.rmSync(scanFolder, { recursive: true });

  assert.strictEqual(scanRun.status, 1);
  assert.ok(scanRun.stdout.includes(`${largeFile} [not scanned] the file is over`), scanRun.stdout.slice(0, 500));
});
