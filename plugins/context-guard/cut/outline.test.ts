import test from 'node:test';
import assert from 'node:assert';
import { outlineOf } from './outline.ts';

const ROOMY_LIMIT_CHARS = 1000;
const ENTRY_MAX_CHARS = 120;

const customerRows = Array.from({ length: 200 }, (_, index) => ({ id: index, name: `customer ${index}` }));

test('one long JSON line lists the whole text\'s keys with sizes and the line\'s start and length', () => {
  const fieldText = JSON.stringify({ customers: customerRows, total: 200 });
  const cutText = fieldText.slice(2000, 6000);

  const outline = outlineOf({ cutText, fieldText, firstLineNumber: 1, limitChars: ROOMY_LIMIT_CHARS });

  assert.match(outline, new RegExp(`JSON keys of the whole text \\(characters\\): customers \\(${JSON.stringify(customerRows).length}\\), total \\(3\\)`));
  assert.match(outline, /\n1: .+ \.\.\. \(4000 characters\)/);
});

test('one long plain line shows its start and its character count, and short plain lines are left out', () => {
  const cutText = ['a short line', 'word '.repeat(600), 'another short line'].join('\n');

  const outline = outlineOf({ cutText, fieldText: cutText, firstLineNumber: 40, limitChars: ROOMY_LIMIT_CHARS });

  const sizeNote = ' ... (3000 characters)';
  assert.deepStrictEqual(outline.split('\n').slice(2), [`41: ${'word '.repeat(600).trim().slice(0, ENTRY_MAX_CHARS - sizeNote.length)}${sizeNote}`]);
});

test('a key of a returned object, alone on its line, is listed', () => {
  const cutText = ['sizes:', '12', '', 'names:', 'a b c'].join('\n');

  const outline = outlineOf({ cutText, fieldText: cutText, firstLineNumber: 1, limitChars: ROOMY_LIMIT_CHARS });

  assert.deepStrictEqual(outline.split('\n').slice(2), ['1: sizes:', '4: names:']);
});

test('text that only starts like JSON gets no keys line', () => {
  const fieldText = '{ sizes: 12 } and more';

  assert.strictEqual(outlineOf({ cutText: fieldText, fieldText, firstLineNumber: 1, limitChars: ROOMY_LIMIT_CHARS }), '');
});

test('keys that do not fit are dropped from the end and the outline stays within its limit', () => {
  const fieldText = JSON.stringify(Object.fromEntries(Array.from({ length: 100 }, (_, index) => [`field${index}`, index])));
  const limitChars = 200;

  const outline = outlineOf({ cutText: '', fieldText, firstLineNumber: 1, limitChars });

  assert.ok(outline.length <= limitChars, String(outline.length));
  assert.match(outline, /: field0 \(1\), field1 \(1\)/);
});
