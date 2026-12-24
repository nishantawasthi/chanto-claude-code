import test from 'node:test';
import assert from 'node:assert';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawnSync } from 'child_process';
import { findOversized, FILE_MAX_CODE_LINES, FUNCTION_MAX_CODE_LINES } from './sizes.ts';

const statements = (count: number) => Array.from({ length: count }, (_, index) => `  const total${index} = ${index};`);
const scriptFunction = (header: string, codeLineCount: number, extraBodyLines: string[] = []) =>
  [header, ...extraBodyLines, ...statements(codeLineCount - 2), '}'].join('\n');
const pythonFunction = (codeLineCount: number) =>
  ['def long_step():', ...Array.from({ length: codeLineCount - 1 }, (_, index) => `    total_${index} = ${index}`)].join('\n');
const topLevelStatements = (count: number) => Array.from({ length: count }, (_, index) => `const total${index} = ${index};`).join('\n');

const subjectsOf = (filePath: string, content: string) => findOversized(filePath, content).map(hit => hit.subject);

test('a function one line past the limit is named with its start line', () => {
  const content = 'const first = 1;\n\n' + scriptFunction('function longStep() {', FUNCTION_MAX_CODE_LINES + 1);
  const [hit] = findOversized('a.js', content);
  assert.deepStrictEqual(hit, { line: 3, subject: 'function longStep', lineCount: 51, limit: 50 });
});

test('a function at the limit is not named', () => {
  assert.deepStrictEqual(findOversized('a.js', scriptFunction('function longStep() {', FUNCTION_MAX_CODE_LINES)), []);
});

test('blank and comment-only lines do not count toward a function', () => {
  const padding = ['', '  // a why comment', '  /* a block', '     comment */', ''];
  const content = scriptFunction('function longStep() {', FUNCTION_MAX_CODE_LINES, padding);
  assert.deepStrictEqual(findOversized('a.js', content), []);
});

test('braces inside strings and comments do not end a function', () => {
  const braceLines = ["  const closing = '}';", '  // } not the end', '  const template = `}`;'];
  const content = scriptFunction('function longStep() {', FUNCTION_MAX_CODE_LINES - 1, braceLines);
  assert.deepStrictEqual(subjectsOf('a.js', content), ['function longStep']);
});

test('arrow functions and methods with block bodies are measured', () => {
  const arrow = scriptFunction('const buildReport = async (rows) => {', FUNCTION_MAX_CODE_LINES + 1);
  const method = ['class Report {', scriptFunction('  async render(rows) {', FUNCTION_MAX_CODE_LINES + 1), '}'].join('\n');
  assert.deepStrictEqual(subjectsOf('a.ts', arrow), ['function buildReport']);
  assert.deepStrictEqual(subjectsOf('a.ts', method), ['function render']);
});

const typedHeaders = [
  ['generics after a method name', '  run<T>(a: T) {', 'function run'],
  ['generics after a function name', 'function foo<T>(a: T) {', 'function foo'],
  ['default parameters that call functions', '  run(a = now(), b = 1) {', 'function run'],
  ['a function return type with braces', 'function f(a): { ok: boolean } {', 'function f'],
  ['a method return type with braces', '  run(a): { ok: boolean } {', 'function run'],
  ['a comment before the braces of its return type', 'function f(a): /* true once the month is closed */ { ok: boolean } {', 'function f'],
  ['a union return type with braces', '  run(a): { ok: true } | { ok: false } {', 'function run'],
  ['a generic return type with braces', '  run(a): Promise<{ ok: boolean }> {', 'function run'],
  ['a conditional return type with braces', '  run<T>(a: T): T extends string ? { ok: true } : { ok: false } {', 'function run'],
];

for (const [shape, header, subject] of typedHeaders) {
  test(`a TypeScript function is measured with ${shape}`, () => {
    const body = scriptFunction(header, FUNCTION_MAX_CODE_LINES + 1);
    const content = header.startsWith(' ') ? ['class Report {', body, '}'].join('\n') : body;
    assert.deepStrictEqual(subjectsOf('a.ts', content), [subject]);
  });
}

test('a regex literal holding a brace does not end a function', () => {
  const regexLines = ['  const closing = /[}]/;', '  const opening = /{/g;'];
  const content = scriptFunction('function longStep() {', FUNCTION_MAX_CODE_LINES - 1, regexLines);
  assert.deepStrictEqual(subjectsOf('a.js', content), ['function longStep']);
});

test('a method call that is not a definition is not measured', () => {
  const content = ['class Report {', '  render() {', '    return this.rows.map(row => row.id);', '  }', '}'].join('\n');
  assert.deepStrictEqual(findOversized('a.ts', content), []);
});

test('a very long line does not stall the name lookup', () => {
  const minifiedLine = 'x'.repeat(200000) + ' = function () {';
  const startedAt = Date.now();
  findOversized('a.js', minifiedLine + '\n}');
  assert.ok(Date.now() - startedAt < 2000);
});

test('a TypeScript overload without a body is not measured', () => {
  const content = 'function parse(raw: string): number;\n' + scriptFunction('function parse(raw: unknown) {', FUNCTION_MAX_CODE_LINES);
  assert.deepStrictEqual(findOversized('a.ts', content), []);
});

test('a Python def one line past the limit is named, at the limit it is not', () => {
  assert.deepStrictEqual(subjectsOf('a.py', pythonFunction(FUNCTION_MAX_CODE_LINES + 1)), ['function long_step']);
  assert.deepStrictEqual(findOversized('a.py', pythonFunction(FUNCTION_MAX_CODE_LINES)), []);
});

test('a docstring and a bare triple-quoted string are not code lines', () => {
  const docstring = ['    """Summary line.', '', '    Details line.', '    """'];
  const bareString = ["    '''", '    a note', "    '''"];
  const body = Array.from({ length: FUNCTION_MAX_CODE_LINES - 1 }, (_, index) => `    total_${index} = ${index}`);
  const content = ['def long_step():', ...docstring, ...bareString, ...body].join('\n');
  assert.deepStrictEqual(findOversized('a.py', content), []);
});

test('triple quotes inside an ordinary string do not hide the docstring after them', () => {
  const docstring = ['    """Summary line.', '', '    Details line.', '    """'];
  const body = Array.from({ length: FUNCTION_MAX_CODE_LINES - 1 }, (_, index) => `    total_${index} = ${index}`);
  const content = ["TRIPLE_QUOTE = '\"\"\"'", 'def long_step():', ...docstring, ...body].join('\n');
  assert.deepStrictEqual(findOversized('a.py', content), []);
});

test('a triple-quoted string assigned to a name is a code line', () => {
  const body = Array.from({ length: FUNCTION_MAX_CODE_LINES - 2 }, (_, index) => `    total_${index} = ${index}`);
  const content = ['def long_step():', '    query = """', '    select 1', '    """', ...body].join('\n');
  assert.deepStrictEqual(subjectsOf('a.py', content), ['function long_step']);
});

test('the closing quotes of an assigned string do not hide the function after it', () => {
  const assignedString = ['query = """', 'select 1', '"""', ''];
  const content = [...assignedString, pythonFunction(FUNCTION_MAX_CODE_LINES + 1), '', 'NOTE = """done"""'].join('\n');
  assert.deepStrictEqual(subjectsOf('a.py', content), ['function long_step']);
});

test('a Python def ends where the indentation returns', () => {
  const content = pythonFunction(10) + '\n\n\n' + topLevelStatements(60).replace(/const |;/g, '');
  assert.deepStrictEqual(findOversized('a.py', content), []);
});

test('a file one line past the limit is named, at the limit it is not', () => {
  assert.deepStrictEqual(findOversized('big.js', topLevelStatements(FILE_MAX_CODE_LINES + 1)),
    [{ line: 1, subject: 'file', lineCount: 501, limit: 500 }]);
  assert.deepStrictEqual(findOversized('big.js', topLevelStatements(FILE_MAX_CODE_LINES)), []);
});

test('blank and comment lines do not count toward the file', () => {
  const content = topLevelStatements(FILE_MAX_CODE_LINES) + '\n\n// a why comment\n\n';
  assert.deepStrictEqual(findOversized('big.js', content), []);
});

test('a test file is exempt from both size limits', () => {
  assert.deepStrictEqual(findOversized('big.test.js', topLevelStatements(FILE_MAX_CODE_LINES + 1)), []);
  assert.deepStrictEqual(findOversized('big.test.js', scriptFunction('describe(\'refunds\', () => {', FUNCTION_MAX_CODE_LINES + 1)), []);
});

test('the scan reports size hits and the write guard does not', () => {
  const scanDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'clean-code-sizes-'));
  const scanTarget = path.join(scanDirectory, 'big.js');
  const content = topLevelStatements(FILE_MAX_CODE_LINES + 1);
  fs.writeFileSync(scanTarget, content);

  const guard = path.join(import.meta.dirname, '..', 'hooks', 'guard.ts');
  const scanRun = spawnSync('node', [guard, '--scan', scanTarget], { encoding: 'utf8' });
  const guardRun = spawnSync('node', [guard], {
    input: JSON.stringify({ tool_name: 'Write', tool_input: { file_path: scanTarget, content } }),
    encoding: 'utf8',
    env: { ...process.env, CLEAN_CODE_GUARD: '' },
  });
  fs.rmSync(scanDirectory, { recursive: true });

  assert.ok(scanRun.stdout.includes('[size] L1 file: 501 code lines (limit 500)'), scanRun.stdout);
  assert.strictEqual(guardRun.stdout, '');
});
