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
  ['two lines of text and a bug report', 'a.ts', '// Node drops the header\n// on a redirect\n// https://github.com/nodejs/node/issues/12\nrun();', 1, 3],
  ['a fact and a pull request', 'a.ts', '// Node drops the header on a redirect\n// https://github.com/nodejs/node/pull/12\nrun();', 1, 2],
  ['a fact and a path that only looks like a tracker', 'a.ts', '// Totals are in cents\n// example.com/b/1\nrun();', 1, 2],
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
  ['go doc comment on a struct field', 'a.go', 'type Server struct {\n\t// Timeout bounds one request,\n\t// including its retries.\n\tTimeout time.Duration\n}'],
  ['go doc comment on a const group member', 'a.go', 'const (\n\t// StatusActive marks a live account,\n\t// shown in the list.\n\tStatusActive Status = "active"\n)'],
  ['go doc comment on an iota member', 'a.go', 'const (\n\t// Low is checked monthly,\n\t// High daily.\n\tLow = iota\n)'],
  ['go doc comment on an interface method', 'a.go', 'type Store interface {\n\t// Close releases the pool,\n\t// and waits for open queries.\n\tClose() error\n}'],
  ['ruby doc comment on a method in a class', 'a.rb', 'class Ledger\n  # Sums the ledger in integer cents,\n  # rounded down per invoice.\n  def total\n    1\n  end\nend'],
  ['ruby doc comment on a constant', 'a.rb', 'class Ledger\n  # Rate in percent,\n  # fixed by law.\n  RATE = 10\nend'],
  ['ruby doc comment', 'a.rb', '# Sums the ledger in integer cents,\n# rounded down per invoice.\ndef total\n  1\nend'],
  ['python docstring', 'a.py', 'def total():\n    """Integer cents,\n    rounded down per invoice."""\n    return 1'],
  ['comment lines in a python string', 'a.py', 'TEMPLATE = """\n# Heading\n# Subheading\n"""'],
  ['comment lines in a template literal', 'a.ts', 'const help = `\n// first\n// second\n`;'],
  ['licence notice', 'a.ts', '// Copyright 2026 Example Corp.\n// Licensed under the MIT licence.\nexport {};'],
  ['tool directive with its reason', 'a.ts', '// eslint-disable-next-line no-console\n// the CLI prints its report\nconsole.log(report);'],
  ['fact with a link to its bug report', 'a.ts', '// Node drops the header on a redirect,\n// https://github.com/nodejs/node/issues/12\nredirect();'],
  ['fact and bug report in a block comment', 'a.ts', '/*\n * Node drops the header on a redirect,\n * https://github.com/nodejs/node/issues/12\n */\nredirect();'],
  ['workaround with its upstream link', 'a.ts', '// Safari 17 drops Set-Cookie on a 302\n// https://bugs.webkit.org/show_bug.cgi?id=12345\nredirect();'],
  ['heredoc body in a shell script', 'a.sh', "cat <<EOF\n# Title\n# Second heading\nEOF"],
  ['quoted heredoc body', 'a.sh', "cat <<'EOF' > README.md\n# Title\n# Second heading\nEOF"],
  ['indented heredoc body', 'a.sh', "if true; then\n  cat <<-EOF\n\t# Title\n\t# Second heading\n\tEOF\nfi"],
  ['shebang then one comment', 'a.sh', '#!/bin/sh\n# Runs from the repo root\necho 1'],
] as const;

for (const [shape, filePath, content] of allowedComments) {
  test(`lets a one line comment or an exempt one through: ${shape}`, () => {
    assert.deepStrictEqual(findLongComments(content, filePath), []);
  });
}

test('flags comments after a heredoc has ended', () => {
  const content = 'cat <<EOF\n# Title\nEOF\n# Totals are in cents\n# and rounded down\necho 1';
  assert.deepStrictEqual(findLongComments(content, 'a.sh'), [{ line: 4, textLineCount: 2 }]);
});

test('lets a comment through when every line predates the write', () => {
  const existingLines = new Set(['// Totals are in cents', '// and rounded down']);
  assert.deepStrictEqual(findLongComments('// Totals are in cents\n// and rounded down\nrun();', 'a.ts', { existingLines }), []);
});

test('flags a comment that grows past one line in this write', () => {
  const existingLines = new Set(['// Totals are in cents']);
  assert.deepStrictEqual(findLongComments('// Totals are in cents\n// and rounded down\nrun();', 'a.ts', { existingLines }), [{ line: 1, textLineCount: 2 }]);
});

test('reads the line after an edited doc comment from the file', () => {
  const edited = '// Serve listens on the address,\n// and blocks until it stops.';
  assert.deepStrictEqual(findLongComments(edited, 'a.go', { lineAfterSnippet: 'func Serve() error {' }), []);
  assert.deepStrictEqual(findLongComments(edited + '\n', 'a.go', { lineAfterSnippet: '\tTimeout time.Duration' }), []);
  assert.deepStrictEqual(findLongComments(edited, 'a.go', { lineAfterSnippet: 'run()' }), [{ line: 1, textLineCount: 2 }]);
});

test('still flags two comment lines above a statement inside a go function', () => {
  const content = 'func Serve() {\n\t// Totals are in cents\n\t// and rounded down\n\ttotal := 1\n}';
  assert.deepStrictEqual(findLongComments(content, 'a.go'), [{ line: 2, textLineCount: 2 }]);
});

test('skips a file the guard does not read', () => {
  assert.deepStrictEqual(findLongComments('// one\n// two', 'notes.md'), []);
});
