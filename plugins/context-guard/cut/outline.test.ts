import test from 'node:test';
import assert from 'node:assert';
import { outlineOf } from './outline.ts';

const ROOMY_LIMIT_CHARS = 1000;
const ENTRY_MAX_CHARS = 120;

const customerRows = Array.from({ length: 200 }, (_, index) => ({ id: index, name: `customer ${index}` }));

test('one long JSON line lists the whole text\'s keys with sizes and the line\'s start and length', () => {
  const fieldText = JSON.stringify({ customers: customerRows, total: 200 });
  const cutText = fieldText.slice(2000, 6000);

  const outline = outlineOf({ cutText, fieldText, fieldFirstLineNumber: 1, firstLineNumber: 1, limitChars: ROOMY_LIMIT_CHARS });

  assert.match(outline, new RegExp(`JSON keys of the whole text \\(characters\\): customers \\(${JSON.stringify(customerRows).length}\\), total \\(3\\)`));
  assert.match(outline, new RegExp(`\\n1: .+ \\.\\.\\. \\(${fieldText.length} characters\\)`));
});

test('one long plain line shows its start and its character count, and short plain lines are left out', () => {
  const cutText = ['a short line', 'word '.repeat(600), 'another short line'].join('\n');

  const outline = outlineOf({ cutText, fieldText: cutText, fieldFirstLineNumber: 40, firstLineNumber: 40, limitChars: ROOMY_LIMIT_CHARS });

  const sizeNote = ' ... (3000 characters)';
  assert.deepStrictEqual(outline.split('\n').slice(2), [`41: ${'word '.repeat(600).trim().slice(0, ENTRY_MAX_CHARS - sizeNote.length)}${sizeNote}`]);
});

test('a cut that starts inside a long line reports the whole line\'s length, found by line number in the field text', () => {
  const longLine = 'word '.repeat(600);
  const fieldText = ['first line', longLine, 'last line'].join('\n');
  const cutText = longLine.slice(1000) + '\nlast line';

  const outline = outlineOf({ cutText, fieldText, fieldFirstLineNumber: 2, firstLineNumber: 3, limitChars: ROOMY_LIMIT_CHARS });

  assert.match(outline, /\n3: .+ \.\.\. \(3000 characters\)$/);
});

test('a key of a returned object, alone on its line, is listed', () => {
  const cutText = ['sizes:', '12', '', 'names:', 'a b c'].join('\n');

  const outline = outlineOf({ cutText, fieldText: cutText, fieldFirstLineNumber: 1, firstLineNumber: 1, limitChars: ROOMY_LIMIT_CHARS });

  assert.deepStrictEqual(outline.split('\n').slice(2), ['1: sizes:', '4: names:']);
});

test('text that only starts like JSON gets no keys line', () => {
  const fieldText = '{ sizes: 12 } and more';

  assert.strictEqual(outlineOf({ cutText: fieldText, fieldText, fieldFirstLineNumber: 1, firstLineNumber: 1, limitChars: ROOMY_LIMIT_CHARS }), '');
});

test('JSON keys and outline entries share the title of the cut part', () => {
  const fieldText = JSON.stringify({ report: '# Heading\\nbody', total: 1 });
  const cutText = '# Heading';

  const outline = outlineOf({ cutText, fieldText, fieldFirstLineNumber: 1, firstLineNumber: 1, limitChars: ROOMY_LIMIT_CHARS });

  assert.match(outline, /^\nOutline of the cut part \(line: text\):\nJSON keys of the whole text \(characters\): report \(\d+\), total \(1\)\n1: # Heading$/);
});

test('JSON keys that are not an object are not listed', () => {
  const fieldText = '[1, 2, 3]';

  assert.strictEqual(outlineOf({ cutText: fieldText, fieldText, fieldFirstLineNumber: 1, firstLineNumber: 1, limitChars: ROOMY_LIMIT_CHARS }), '');
});

test('keys that do not fit are dropped from the end and the outline stays within its limit', () => {
  const fieldText = JSON.stringify(Object.fromEntries(Array.from({ length: 100 }, (_, index) => [`field${index}`, index])));
  const limitChars = 200;

  const outline = outlineOf({ cutText: '', fieldText, fieldFirstLineNumber: 1, firstLineNumber: 1, limitChars });

  assert.ok(outline.length <= limitChars, String(outline.length));
  assert.ok(outline.startsWith('\nJSON keys of the whole text'), outline);
  assert.doesNotMatch(outline, /Outline of the cut part/);
  assert.match(outline, /: field0 \(1\), field1 \(1\)/);
});
