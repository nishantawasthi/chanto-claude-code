import test from 'node:test';
import assert from 'node:assert';
import { readsWholeFile } from './whole-file-read.ts';

const LARGE_SCRIPT_MS_LIMIT = 50;

const wholeReads: [string, string][] = [
  ['file text', "const plan = await file('docs/plan.md').text();"],
  ['file lines with a nested call', 'const rows = await file(path.join(folder, name)).lines();'],
  ['a shell cat', 'const log = await $`cat ${logPath}`.text();'],
];

const partReads: [string, string][] = [
  ['a file slice', "const part = await file('docs/plan.md').slice(40, 60);"],
  ['a piped cat', 'const head = await $`cat ${logPath} | head -20`.text();'],
  ['a cat that writes a file', 'await $`cat > ${notePath}`;'],
  ['a search', 'const hits = await $`rg -n budget src`.text();'],
];

for (const [label, scriptCode] of wholeReads) {
  test(`${label} counts as a whole file read`, () => {
    assert.strictEqual(readsWholeFile(scriptCode), true);
  });
}

for (const [label, scriptCode] of partReads) {
  test(`${label} does not count as a whole file read`, () => {
    assert.strictEqual(readsWholeFile(scriptCode), false);
  });
}

test('a large script with many open parentheses is checked quickly', () => {
  const largeScript = 'file(('.repeat(20_000) + 'cat '.repeat(20_000);

  const startMs = performance.now();
  readsWholeFile(largeScript);

  assert.ok(performance.now() - startMs < LARGE_SCRIPT_MS_LIMIT);
});
