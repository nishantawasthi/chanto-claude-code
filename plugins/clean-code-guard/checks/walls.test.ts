import test from 'node:test';
import assert from 'node:assert';
import { findWalls, WALL_MAX_RUN } from './walls.ts';
import type { ParsedMarker } from './source-text.ts';

const statements = (makeLine: (index: number) => string) => Array.from({ length: WALL_MAX_RUN }, (_, index) => makeLine(index));
const scriptWall = statements(index => `const total${index} = ${index};`);
const pythonWall = statements(index => `total_${index} = ${index}`);

const wallsAfterAQuote: [string, ParsedMarker, string[]][] = [
  ['a backtick in a comment', '//', ['// A lone ` starts a template', '', ...scriptWall]],
  ['a backtick in a string', '//', ["const backtick = '`';", '', ...scriptWall]],
  ['a backtick in a regex literal', '//', ['const hasBacktick = /`/.test(line);', '', ...scriptWall]],
  ['triple quotes in a python comment', '#', ['# A docstring opens with """', '', ...pythonWall]],
  ['triple quotes in a python string', '#', ["TRIPLE_QUOTE = '\"\"\"'", '', ...pythonWall]],
];

for (const [place, marker, lines] of wallsAfterAQuote) {
  test(`a wall after ${place} is found`, () => {
    assert.deepStrictEqual(findWalls(lines.join('\n'), marker), [{ startLine: 3, endLine: lines.length, statementCount: WALL_MAX_RUN }]);
  });
}

const linesInsideStrings: [string, ParsedMarker, string[]][] = [
  ['a template string', '//', ['const script = `', ...scriptWall, '`;']],
  ['a template string that an edit leaves open', '//', ['const script = `', ...scriptWall]],
  ['a python string', '#', ['SCRIPT = """', ...pythonWall, '"""']],
  ['a python string that an edit leaves open', '#', ['SCRIPT = """', ...pythonWall]],
];

for (const [place, marker, lines] of linesInsideStrings) {
  test(`lines inside ${place} are no wall`, () => {
    assert.deepStrictEqual(findWalls(lines.join('\n'), marker), []);
  });
}
