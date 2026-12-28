import test from 'node:test';
import assert from 'node:assert';
import { checksCaseChains, findCaseChains } from './case-chains.ts';
import { denialFor } from '../hooks/guard-denial.ts';

const SCRIPT_MARKER = '//';
const PYTHON_MARKER = '#';

const flaggedChains = [
  ['strings', SCRIPT_MARKER, "if (kind === 'a') {\n  one();\n} else if (kind === 'b') {\n  two();\n} else if (kind === 'c') {\n  three();\n}", '3 branches on kind'],
  ['bodies without braces', SCRIPT_MARKER, "if (kind === 'a') one();\nelse if (kind === 'b') two();\nelse if (kind === 'c') three();\nelse four();", '3 branches on kind'],
  ['bodies without braces or semicolons', SCRIPT_MARKER, "if (kind === 'a') one()\nelse if (kind === 'b') two()\nelse if (kind === 'c') three()\n", '3 branches on kind'],
  ['enum members, with the constant first', SCRIPT_MARKER, 'if (Status.Open === order.status) {} else if (Status.Paid === order.status) {} else if (Status.Late === order.status) {}', '3 branches on order.status'],
  ['two cases in one branch', SCRIPT_MARKER, "if (kind === 'a' || kind === 'b') {} else if (kind === 'c') {} else if (kind === 'd') {}", '3 branches on kind'],
  ['Python strings', PYTHON_MARKER, 'if kind == "a":\n    one()\nelif kind == "b":\n    two()\nelif kind == "c":\n    three()\nelse:\n    four()', '3 branches on kind'],
  ['Python membership', PYTHON_MARKER, 'if kind in ("a", "b"):\n    one()\nelif kind == Kind.C:\n    two()\nelif kind is None:\n    three()', '3 branches on kind'],
  ['Python subscripts', PYTHON_MARKER, 'if row["kind"] == 1:\n    one()\nelif row["kind"] == 2:\n    two()\nelif row["kind"] == 3:\n    three()', '3 branches on row["kind"]'],
] as const;

for (const [shape, marker, content, reason] of flaggedChains) {
  test(`flags a chain on ${shape}`, () => {
    const [chain, ...otherChains] = findCaseChains(content, marker);
    assert.ok(chain.text.endsWith(`(${reason})`), chain.text);
    assert.deepStrictEqual([chain.line, otherChains], [1, []]);
  });
}

const allowedChains = [
  ['two branches', SCRIPT_MARKER, "if (kind === 'a') {} else if (kind === 'b') {} else {}"],
  ['a branch that tests something else', SCRIPT_MARKER, "if (kind === 'a') {} else if (kind === 'b') {} else if (kind === 'c') {} else if (isLate(order)) {}"],
  ['a second condition in a branch', SCRIPT_MARKER, "if (kind === 'a') {} else if (kind === 'b') {} else if (kind === 'c' && isLate) {}"],
  ['different values', SCRIPT_MARKER, "if (kind === 'a') {} else if (status === 'b') {} else if (size === 'c') {}"],
  ['ranges', SCRIPT_MARKER, 'if (age < 10) {} else if (age < 20) {} else if (age < 30) {}'],
  ['comparisons with another variable', SCRIPT_MARKER, 'if (kind === first) {} else if (kind === second) {} else if (kind === third) {}'],
  ['separate ifs', SCRIPT_MARKER, "if (kind === 'a') return 1;\nif (kind === 'b') return 2;\nif (kind === 'c') return 3;"],
  ['a chain inside a string', SCRIPT_MARKER, "const example = \"if (k === 1) {} else if (k === 2) {} else if (k === 3) {}\";"],
  ['Python bare names, which match would bind', PYTHON_MARKER, 'if outcome == SENT:\n    one()\nelif outcome == PART_SENT:\n    two()\nelif outcome == OPEN:\n    three()'],
  ['Python subscripts with different keys', PYTHON_MARKER, 'if row["kind"] == 1:\n    one()\nelif row["type"] == 2:\n    two()\nelif row["size"] == 3:\n    three()'],
  ['Python negated tests', PYTHON_MARKER, 'if kind is not None:\n    one()\nelif kind == "b":\n    two()\nelif kind not in ("c",):\n    three()'],
] as const;

for (const [shape, marker, content] of allowedChains) {
  test(`allows ${shape}`, () => {
    assert.deepStrictEqual(findCaseChains(content, marker), []);
  });
}

const twoCases = "if (kind === 'a') {} else if (kind === 'b') {}";
const threeCases = `${twoCases} else if (kind === 'c') {}`;

const caseAdditions = [
  ['last', `${threeCases} else if (kind === 'd') {}`],
  ['first', `if (kind === 'd') {} else ${threeCases}`],
];

for (const [position, content] of caseAdditions) {
  test(`allows a new ${position} case in a chain the file already had`, () => {
    assert.deepStrictEqual(findCaseChains(content, SCRIPT_MARKER, { existingContent: threeCases }), []);
  });
}

test('flags a chain that grows from two cases to three', () => {
  assert.strictEqual(findCaseChains(threeCases, SCRIPT_MARKER, { existingContent: twoCases }).length, 1);
});

test('flags a copy of a chain the file already had', () => {
  assert.strictEqual(findCaseChains(`${threeCases}\n${threeCases}`, SCRIPT_MARKER, { existingContent: threeCases }).length, 1);
});

test('the guard denies a new chain', () => {
  assert.match(denialFor('kinds.ts', threeCases) ?? '', /\[case chains\][\s\S]*3 branches on kind/);
});

test('checks script and Python files only', () => {
  assert.deepStrictEqual(['a.ts', 'a.PY', 'a.go', 'a.md'].map(checksCaseChains), [true, true, false, false]);
});
