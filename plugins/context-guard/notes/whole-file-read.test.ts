import test from 'node:test';
import assert from 'node:assert';
import { readsWholeFile } from './whole-file-read.ts';

const wholeReads: [string, string][] = [
  ['file text', "const plan = await file('docs/plan.md').text();"],
  ['file lines with a nested call', 'const rows = await file(path.join(folder, name)).lines();'],
  ['a shell cat', 'const log = await $`cat ${logPath}`.text();'],
  ['a cat in a command substitution', "const log = await $`echo $(cat notes.txt)`.text();"],
];

const partReads: [string, string][] = [
  ['a file slice', "const part = await file('docs/plan.md').slice(40, 60);"],
  ['a piped cat', 'const head = await $`cat ${logPath} | head -20`.text();'],
  ['a cat that writes a file', 'await $`cat > ${notePath}`;'],
  ['a search', 'const hits = await $`rg -n budget src`.text();'],
  ['the word cat in a comment', '// one cat per row\nconst rows = animals.length;'],
  ['the word cat in a string', "const label = 'cat food';"],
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

test('a large script with many open parentheses and many cats is no whole file read', () => {
  const largeScript = 'file(('.repeat(20_000) + 'cat '.repeat(20_000);

  assert.strictEqual(readsWholeFile(largeScript), false);
});

test('a shell line with many cats that ends in a pipe is no whole file read', () => {
  const pipedCats = '`' + 'cat '.repeat(20_000) + '|';

  assert.strictEqual(readsWholeFile(pipedCats), false);
});
