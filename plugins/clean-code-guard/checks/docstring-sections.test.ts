import test from 'node:test';
import assert from 'node:assert';
import { findDocstringSections } from './docstring-sections.ts';

const pythonFunctionWith = (...docstringLines: string[]) =>
  `def month_total_cents(org_id):\n    """Cents, rounded down per invoice.\n\n${docstringLines.map(line => `    ${line}`).join('\n')}\n    """\n    return 1`;
const jsdocFunctionWith = (...tagLines: string[]) =>
  `/**\n * Cents, rounded down per invoice.\n${tagLines.map(line => ` * ${line}`).join('\n')}\n */\nexport function monthTotalCents(orgId: string): number { return 1; }`;
const sectionsOf = (content: string, filePath: string) => findDocstringSections(content, filePath).flatMap(docstring => docstring.sections);

const pythonSections = [
  ['Args:', ['Args:', '    org_id: the organisation.']],
  ['Arguments:', ['Arguments:', '    org_id: the organisation.']],
  ['Parameters:', ['Parameters:', '    org_id: the organisation.']],
  ['Params:', ['Params:', '    org_id: the organisation.']],
  ['Returns:', ['Returns:', '    The total in cents.']],
  ['Return:', ['Return:', '    The total in cents.']],
  ['Yields:', ['Yields:', '    Each invoice total.']],
  ['Parameters', ['Parameters', '----------', 'org_id : str']],
  ['Returns', ['Returns', '-------', 'int']],
] as const;

for (const [section, docstringLines] of pythonSections) {
  test(`flags a python docstring section that repeats the signature: ${section}`, () => {
    assert.deepStrictEqual(sectionsOf(pythonFunctionWith(...docstringLines), 'ledger.py'), [section]);
  });
}

test('reports each docstring once at its first line with every section', () => {
  const content = pythonFunctionWith('Args:', '    org_id: the organisation.', 'Returns:', '    The total.');
  assert.deepStrictEqual(findDocstringSections(content, 'ledger.py'), [{ line: 2, sections: ['Args:', 'Returns:'] }]);
});

const allowedPython = [
  ['Raises:', pythonFunctionWith('Raises:', '    KeyError: the organisation is unknown.')],
  ['Example:', pythonFunctionWith('Example:', '    month_total_cents("org")')],
  ['numpy Raises', pythonFunctionWith('Raises', '------', 'KeyError')],
  ['a sentence that starts with Returns', pythonFunctionWith('Returns the total of every open invoice.')],
  ['a header with text on its line', pythonFunctionWith('Returns: the total of every open invoice.')],
  ['Parameters without an underline', pythonFunctionWith('Parameters', 'come from the request.')],
  ['a section in a string that is not a docstring', 'USAGE = """\nArgs:\n    org_id: the organisation.\n"""'],
] as const;

for (const [shape, content] of allowedPython) {
  test(`lets a python docstring through: ${shape}`, () => {
    assert.deepStrictEqual(sectionsOf(content, 'ledger.py'), []);
  });
}

const typedTags = [
  ['@param {string} orgId the organisation', '@param {string}'],
  ['@returns {number} the total', '@returns {number}'],
  ['@return {number}', '@return {number}'],
  ['@arg {string} orgId', '@arg {string}'],
  ['@param {Record<string, number>} totals', '@param {Record<string, number>}'],
] as const;

for (const [tagLine, tag] of typedTags) {
  test(`flags a jsdoc brace type in typescript: ${tagLine}`, () => {
    assert.deepStrictEqual(sectionsOf(jsdocFunctionWith(tagLine), 'ledger.ts'), [tag]);
  });
}

test('flags jsdoc brace types in every typescript extension', () => {
  for (const filePath of ['ledger.tsx', 'ledger.mts', 'ledger.cts']) {
    assert.deepStrictEqual(sectionsOf(jsdocFunctionWith('@param {string} orgId'), filePath), ['@param {string}'], filePath);
  }
});

const allowedJsdoc = [
  ['returns with an inline link tag', 'ledger.ts', jsdocFunctionWith('@returns {@link Session} for the signed-in user.')],
  ['param without a type', 'ledger.ts', jsdocFunctionWith('@param orgId the organisation whose invoices are totalled')],
  ['returns without a type', 'ledger.ts', jsdocFunctionWith('@returns the total of open invoices only')],
  ['throws with a type', 'ledger.ts', jsdocFunctionWith('@throws {RangeError} when the month is in the future')],
  ['brace types in plain javascript', 'ledger.js', jsdocFunctionWith('@param {string} orgId', '@returns {number}')],
  ['brace types in a block comment', 'ledger.ts', '/*\n * @param {string} orgId\n */\nrun();'],
] as const;

for (const [shape, filePath, content] of allowedJsdoc) {
  test(`lets a jsdoc through: ${shape}`, () => {
    assert.deepStrictEqual(sectionsOf(content, filePath), []);
  });
}

test('lets a docstring through when every line predates the write', () => {
  const content = pythonFunctionWith('Args:', '    org_id: the organisation.');
  const existingLines = new Set(content.split('\n').map(line => line.trim()).filter(Boolean));
  assert.deepStrictEqual(findDocstringSections(content, 'ledger.py', { existingLines }), []);
});
