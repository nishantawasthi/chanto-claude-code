import test from 'node:test';
import assert from 'node:assert';
import { capTextFields } from './cap-fields.ts';
import type { CappedResult } from './cap-fields.ts';
import { TEXT_FIELD_NAMES } from './text-fields.ts';
import type { TextField } from './text-fields.ts';

const SAVED_FILE_PATH = '/data/results/session-1/toolu_1.txt';
const DEFAULT_LIMITS = { capChars: 8000, minimumSavingChars: 2000 };

const numberedLines = (count: number, lineOf = (lineNumber: number) => `line ${lineNumber} of the report`) =>
  Array.from({ length: count }, (_, index) => lineOf(index + 1)).join('\n');

const OUTLINE_TITLE = 'Outline of the cut part (line: text):';

const resultField = (text: string): TextField => ({ name: 'result', text });

function headAndTailOf(capped: string): { head: string, tail: string } {
  const markerStart = capped.indexOf('\n[context-guard]');
  const [, , ...afterMarker] = capped.slice(markerStart + 1).split('\n');
  const outlineLineCount = afterMarker[0] === OUTLINE_TITLE ? outlineLinesOf(capped).length + 1 : 0;

  return { head: capped.slice(0, markerStart), tail: afterMarker.slice(outlineLineCount).join('\n') };
}

function outlineLinesOf(capped: string): string[] {
  const cappedLines = capped.split('\n');
  const afterTitle = cappedLines.slice(cappedLines.indexOf(OUTLINE_TITLE) + 1);
  const outlineEnd = afterTitle.findIndex(line => !/^\d+: /.test(line));

  return afterTitle.slice(0, outlineEnd === -1 ? undefined : outlineEnd);
}

function capOrFail(fields: TextField[], limits = DEFAULT_LIMITS): CappedResult {
  const cappedResult = capTextFields(fields, limits, SAVED_FILE_PATH);
  assert.ok(cappedResult, 'the fields are capped');
  return cappedResult;
}

function randomGenerator(seed: number): (limit: number) => number {
  let state = seed;
  return limit => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state % limit;
  };
}

for (const [length, isCapped] of [[8000, false], [9000, false], [9999, false], [10000, true], [60000, true]] as const) {
  test(`a ${length} character result is ${isCapped ? 'capped' : 'passed whole'} with the default cap and minimum saving`, () => {
    assert.strictEqual(capTextFields([resultField('x'.repeat(length))], DEFAULT_LIMITS, SAVED_FILE_PATH) !== undefined, isCapped);
  });
}

test('capped text never exceeds the cap over many random sizes, line lengths and caps', () => {
  const randomBelow = randomGenerator(20261218);
  let cappedRounds = 0;

  for (let round = 0; round < 400; round += 1) {
    const capChars = 2000 + randomBelow(30000);
    const fields = TEXT_FIELD_NAMES.filter(() => randomBelow(3) > 0).map(name => {
      const lineChars = 1 + randomBelow(randomBelow(4) === 0 ? 50000 : 200);
      const fieldChars = randomBelow(4) === 0 ? randomBelow(1500) : randomBelow(200000);
      const line = ['', 'Error: ', '## see src/app/main.ts '][randomBelow(3)] + 'y'.repeat(lineChars) + '\n';
      return { name, text: line.repeat(Math.ceil(fieldChars / line.length)).slice(0, fieldChars) };
    });
    const cappedResult = capTextFields(fields, { capChars, minimumSavingChars: 0 }, SAVED_FILE_PATH);
    const charactersAfter = fields.reduce((total, field) => total + (cappedResult?.cappedTexts[field.name] ?? field.text).length, 0);

    assert.ok(charactersAfter <= capChars, `round ${round}: ${charactersAfter} > ${capChars}`);
    assert.strictEqual(cappedResult?.charactersAfter ?? charactersAfter, charactersAfter);
    cappedRounds += cappedResult ? 1 : 0;
  }

  assert.ok(cappedRounds > 200, `only ${cappedRounds} of 400 rounds were capped`);
});

test('a cut keeps the first 60% and last 40% of the kept text, each cut on a line break', () => {
  const text = numberedLines(3000);
  const capped = capOrFail([resultField(text)]).cappedTexts.result ?? '';
  const { head, tail } = headAndTailOf(capped);

  assert.ok(text.startsWith(head) && head.endsWith('\n'), 'the head is whole lines from the start');
  assert.ok(text.endsWith(tail) && text.at(-tail.length - 1) === '\n', 'the tail is whole lines to the end');
  assert.ok(Math.abs(head.length / (head.length + tail.length) - 0.6) < 0.03, `head share ${head.length} of ${head.length + tail.length}`);
});

test('the marker says how many characters were cut, the saved file path and how to read it', () => {
  const text = numberedLines(3000);
  const capped = capOrFail([resultField(text)]).cappedTexts.result ?? '';
  const cutChars = Number(/Cut (\d+) characters of result/.exec(capped)?.[1]);

  assert.ok(cutChars > 0 && cutChars < text.length);
  assert.ok(capped.includes(`file(${JSON.stringify(SAVED_FILE_PATH)}).slice(`), 'names the file read');
  assert.ok(capped.includes(`rg pattern ${JSON.stringify(SAVED_FILE_PATH)}`), 'names the search');
});

test('the saved file holds every cut field whole under a header line', () => {
  const fields: TextField[] = [resultField(numberedLines(3000)), { name: 'stderr', text: numberedLines(2000, lineNumber => `warning ${lineNumber}`) }];
  const savedLines = capOrFail(fields).savedFileText.split('\n');

  assert.strictEqual(savedLines[0], `=== context-guard saved result, ${fields[0].text.length} characters ===`);
  assert.strictEqual(savedLines.slice(1, 3001).join('\n'), fields[0].text);
  assert.strictEqual(savedLines[3001], `=== context-guard saved stderr, ${fields[1].text.length} characters ===`);
  assert.strictEqual(savedLines.slice(3002, 5002).join('\n'), fields[1].text);
});

test('the outline lists headings, paths, errors and totals of the cut part only, with their saved file line numbers', () => {
  const special: Record<number, string> = {
    5: '## Heading in the kept head',
    1200: '## Middle heading',
    1300: 'see plugins/context-guard/cut/budget.ts for the split',
    1400: 'Error: the build broke',
    1500: '# tests 42',
    2995: 'Error: in the kept tail',
  };
  const capped = capOrFail([resultField(numberedLines(3000, lineNumber => special[lineNumber] ?? `line ${lineNumber} of the report`))]).cappedTexts.result ?? '';
  assert.deepStrictEqual(outlineLinesOf(capped), [
    '1201: ## Middle heading',
    '1301: see plugins/context-guard/cut/budget.ts for the split',
    '1401: Error: the build broke',
    '1501: # tests 42',
  ]);
});

test('the outline keeps errors before headings and paths and stays within 1000 characters', () => {
  const lineOf = (lineNumber: number) => (lineNumber % 3 === 0 ? `Error: failure number ${lineNumber}` : `## Heading ${lineNumber} in src/part/${lineNumber}.ts`);
  const capped = capOrFail([resultField(numberedLines(4000, lineOf))]).cappedTexts.result ?? '';
  const outlineText = ['', OUTLINE_TITLE, ...outlineLinesOf(capped)].join('\n');

  assert.ok(outlineText.length <= 1000, `outline is ${outlineText.length} characters`);
  assert.ok(outlineText.includes('Error: failure') && !outlineText.includes('## Heading'), 'errors fill the outline first');
});

test('a short error stays whole while a long result beside it is cut', () => {
  const error = 'TypeError: Cannot read properties of undefined (reading "rows")';
  const cappedResult = capOrFail([resultField(numberedLines(4000)), { name: 'error', text: error }]);

  assert.strictEqual(cappedResult.cappedTexts.error, undefined);
  assert.ok(cappedResult.cappedTexts.result);
  assert.ok(cappedResult.charactersAfter <= DEFAULT_LIMITS.capChars);
});

test('one long line with no line breaks is still cut to the cap', () => {
  const capped = capOrFail([resultField('z'.repeat(100000))]).cappedTexts.result ?? '';

  assert.ok(capped.length <= DEFAULT_LIMITS.capChars && capped.startsWith('zzzz') && capped.endsWith('zzzz'));
});

test('four large fields under a small cap never cut the saved file path in the marker', () => {
  const longSavedPath = "/home/someone/.claude/plugins/data/context-guard-chanto/results/00000000-1111-2222-3333-444444444444/toolu_0123456789abcdefghijkl.txt";
  const fields = TEXT_FIELD_NAMES.map(name => ({ name, text: numberedLines(2000) }));
  const cappedResult = capTextFields(fields, { capChars: 2000, minimumSavingChars: 0 }, longSavedPath);

  assert.ok(cappedResult && cappedResult.charactersAfter <= 2000);
  for (const name of TEXT_FIELD_NAMES) {
    const cappedText = cappedResult.cappedTexts[name] ?? '';
    const pathStarts = cappedText.split('/home/someone').length;
    const pathEnds = cappedText.split('toolu_0123456789abcdefghijkl.txt').length;

    assert.ok(pathStarts > 1 && pathStarts === pathEnds, `${name} cuts a path mid-way: ${cappedText}`);
  }
});
