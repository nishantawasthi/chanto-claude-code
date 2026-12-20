import test from 'node:test';
import assert from 'node:assert';
import { findLongComments } from './comment-length.ts';

const longComments = [
  ['two line comments', 'a.ts', '// Totals are in cents\n// and rounded down\nrun();', 1, 2],
  ['three line comments, reported once', 'a.ts', 'run();\n// one\n// two\n// three\nstop();', 2, 3],
  ['block comment without stars', 'a.ts', '/* Totals are in cents\n   and rounded down */\nrun();', 1, 2],
  ['block comment with stars', 'a.ts', '/*\n * Totals are in cents\n * and rounded down\n */\nrun();', 1, 2],
  ['block comment after code', 'a.ts', 'run(); /* Totals are in cents\n   and rounded down */', 1, 2],
  ['jsx block comment', 'a.tsx', 'const page = (\n  <main>\n    {/* Totals are in cents\n        and rounded down */}\n  </main>\n);', 3, 2],
  ['indented comments in a function', 'a.go', 'func total() int {\n\t// Totals are in cents\n\t// and rounded down\n\treturn 1\n}', 2, 2],
  ['python comments', 'a.py', '# Totals are in cents\n# and rounded down\ntotal = 1', 1, 2],
  ['comments after a shebang', 'a.sh', '#!/bin/sh\n# Totals are in cents\n# and rounded down\necho 1', 2, 2],
  ['sql comments', 'a.sql', '-- Totals are in cents\n-- and rounded down\nSELECT 1;', 1, 2],
  ['ruby comments inside a method', 'a.rb', 'def total\n  # Totals are in cents\n  # and rounded down\n  1\nend', 2, 2],
] as const;

for (const [shape, filePath, content, line, textLineCount] of longComments) {
  test(`flags a comment past one line: ${shape}`, () => {
    assert.deepStrictEqual(findLongComments(content, filePath), [{ line, textLineCount }]);
  });
}

const allowedComments = [
  ['one line comment', 'a.ts', '// Consumption tax rounds down by law\nconst tax = Math.floor(amount * rate);'],
  ['trailing comment then a comment line', 'a.ts', 'run(); // retried by the queue\n// Consumption tax rounds down by law\nconst tax = 1;'],
  ['comments apart', 'a.ts', '// Consumption tax rounds down by law\nconst tax = 1;\n// Points expire after a year\nconst points = 2;'],
  ['comment lines with a blank line between', 'a.ts', '// Consumption tax rounds down by law\n\n// Points expire after a year\nrun();'],
  ['empty comment line', 'a.ts', '// Consumption tax rounds down by law\n//\nrun();'],
  ['one line block comment', 'a.ts', '/* Consumption tax rounds down by law */\nrun();'],
  ['block comment with one line of text', 'a.ts', '/*\n * Consumption tax rounds down by law\n */\nrun();'],
  ['jsdoc', 'a.ts', '/**\n * Amounts are integer cents.\n * @throws RangeError when negative\n */\nexport function total() {}'],
  ['rust doc comment', 'a.rs', '/// Amounts are integer cents,\n/// rounded down.\nfn total() {}'],
  ['rust module doc comment', 'a.rs', '//! Ledger totals,\n//! in integer cents.\nfn total() {}'],
  ['go doc comment', 'a.go', '// Total sums the ledger in integer cents,\n// rounded down per invoice.\nfunc Total() int { return 1 }'],
  ['ruby doc comment', 'a.rb', '# Sums the ledger in integer cents,\n# rounded down per invoice.\ndef total\n  1\nend'],
  ['python docstring', 'a.py', 'def total():\n    """Integer cents,\n    rounded down per invoice."""\n    return 1'],
  ['comment lines in a python string', 'a.py', 'TEMPLATE = """\n# Heading\n# Subheading\n"""'],
  ['comment lines in a template literal', 'a.ts', 'const help = `\n// first\n// second\n`;'],
  ['licence notice', 'a.ts', '// Copyright 2026 Example Corp.\n// Licensed under the MIT licence.\nexport {};'],
  ['tool directive with its reason', 'a.ts', '// eslint-disable-next-line no-console\n// the CLI prints its report\nconsole.log(report);'],
  ['workaround with its upstream link', 'a.ts', '// Safari 17 drops Set-Cookie on a 302\n// https://bugs.webkit.org/show_bug.cgi?id=12345\nredirect();'],
  ['todo with owner', 'a.ts', '// TODO(ann): drop after the v5 cutover\n// once every client calls v5\nlegacy();'],
  ['shebang then one comment', 'a.sh', '#!/bin/sh\n# Runs from the repo root\necho 1'],
] as const;

for (const [shape, filePath, content] of allowedComments) {
  test(`lets a one line comment or an exempt one through: ${shape}`, () => {
    assert.deepStrictEqual(findLongComments(content, filePath), []);
  });
}

test('lets a comment through when every line predates the write', () => {
  const existingLines = new Set(['// Totals are in cents', '// and rounded down']);
  assert.deepStrictEqual(findLongComments('// Totals are in cents\n// and rounded down\nrun();', 'a.ts', { existingLines }), []);
});

test('flags a comment that grows past one line in this write', () => {
  const existingLines = new Set(['// Totals are in cents']);
  assert.deepStrictEqual(findLongComments('// Totals are in cents\n// and rounded down\nrun();', 'a.ts', { existingLines }), [{ line: 1, textLineCount: 2 }]);
});

test('skips a file the guard does not read', () => {
  assert.deepStrictEqual(findLongComments('// one\n// two', 'notes.md'), []);
});
