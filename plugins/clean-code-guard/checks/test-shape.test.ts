import test from 'node:test';
import assert from 'node:assert';
import { checksTestShape, findTestShapeProblems } from './test-shape.ts';
import { denialFor } from '../hooks/guard-denial.ts';
import type { CommentMarker } from './source-text.ts';

const hitLinesOf = (content: string, marker: CommentMarker) => findTestShapeProblems(content, marker).map(hit => hit.line);

const realWaits: [string, CommentMarker, string][] = [
  ['time.sleep', '#', 'def test_refund_is_sent():\n    time.sleep(0.5)'],
  ['asyncio.sleep', '#', 'async def test_refund_is_sent():\n    await asyncio.sleep(1)'],
  ['await sleep', '//', "test('sends the refund', async () => {\n  await sleep(500);\n});"],
  ['await delay', '//', "test('sends the refund', async () => {\n  await delay(100);\n});"],
  ['setTimeout in a promise', '//', "test('sends the refund', async () => {\n  await new Promise(resolve => setTimeout(resolve, 100));\n});"],
  ['playwright timeout', '//', "test('sends the refund', async ({ page }) => {\n  await page.waitForTimeout(1000);\n});"],
  ['cypress wait', '//', "it('sends the refund', () => {\n  cy.wait(500);\n});"],
];

for (const [shape, marker, content] of realWaits) {
  test(`flags a real wait: ${shape}`, () => {
    assert.deepStrictEqual(hitLinesOf(content, marker), [2]);
  });
}

const numberedNames: [string, CommentMarker, string][] = [
  ['python name that is only a number', '#', 'def test_2():\n    assert refund()'],
  ['python case number', '#', 'def test_case_2():\n    assert refund()'],
  ['python it number', '#', 'def test_it_3():\n    assert refund()'],
  ['word and number', '//', "it('test 1', () => {});"],
  ['spec number', '//', "it('spec 3', () => {});"],
  ['it number', '//', "it('it 2', () => {});"],
  ['scenario number', '//', "it('scenario 4', () => {});"],
  ['example number', '//', "it('example 5', () => {});"],
  ['word glued to a number', '//', 'test("case1", () => {});'],
  ['numbered describe', '//', "describe('test 3', () => {});"],
  ['numbered focused test', '//', "test.only('case 2', () => {});"],
];

for (const [shape, marker, content] of numberedNames) {
  test(`flags a numbered test name: ${shape}`, () => {
    assert.deepStrictEqual(hitLinesOf(content, marker), [1]);
  });
}

const allowedTests: [string, CommentMarker, string][] = [
  ['a zero sleep that yields', '#', 'async def test_refund_is_sent():\n    time.sleep(0)\n    await asyncio.sleep(0)'],
  ['a helper whose name starts with sleep', '//', "test('sends the refund', async () => {\n  await sleepUntil(isSent);\n});"],
  ['a timer promise under fake timers', '//', "vi.useFakeTimers();\ntest('sends the refund', async () => {\n  const sent = new Promise(resolve => setTimeout(resolve, 100));\n  vi.advanceTimersByTime(100);\n  await sent;\n});"],
  ['setTimeout outside a promise', '//', "test('schedules the refund', () => {\n  const timer = setTimeout(sendRefund, 100);\n  clearTimeout(timer);\n});"],
  ['cypress waiting for a request', '//', "it('sends the refund', () => {\n  cy.wait('@refund');\n});"],
  ['python name ending in a status code', '#', 'def test_returns_404():\n    assert missing()'],
  ['python name with a version', '#', 'def test_v2_upgrade():\n    assert upgrade()'],
  ['python name ending in a time', '#', 'def test_calls_from_17_00():\n    assert calls()'],
  ['python name ending in a bound', '#', 'def test_rejects_below_0():\n    assert rejects()\n\ndef test_rejects_outside_1_to_18():\n    assert rejects()'],
  ['python name ending in an exit code', '#', 'def test_exits_with_1():\n    assert exits()'],
  ['an msw delay that never ends', '//', "test('shows the spinner', async () => {\n  await delay('infinite');\n  await delay();\n});"],
  ['a title with a number in a sentence', '//', "it('returns 404 for a missing order', () => {});\ntest('handles 2 refunds', () => {});"],
  ['a numbered title inside a string', '//', 'const source = "it(\'test 2\', () => {})";'],
  ['python name ending in a number alone', '#', 'def test_refund_2(self):\n    assert refund()'],
  ['python exit code', '#', 'def test_exit_code_1():\n    assert exits()'],
  ['python n plus 1', '#', 'def test_no_n_plus_1():\n    assert queries()'],
  ['python divide by zero', '#', 'def test_divide_by_0():\n    assert divides()'],
  ['python encoding', '#', 'def test_parse_utf_8():\n    assert parses()'],
  ['python numbers that are the value under test', '#', 'def test_retry_after_3():\n    assert retries()\n\ndef test_retry_after_5():\n    assert retries()\n\ndef test_tls_1_2():\n    assert connects()\n\ndef test_tls_1_3():\n    assert connects()\n\ndef test_page_1():\n    assert pages()\n\ndef test_page_2():\n    assert pages()'],
  ['python different stems with numbers', '#', 'def test_exit_code_1():\n    assert exits()\n\ndef test_parse_utf_8():\n    assert parses()'],
  ['a describe named for an encoding', '//', "describe('base64', () => {});"],
  ['a describe named for a service', '//', "describe('S3', () => {});"],
  ['a title with a status code', '//', "it('returns 404', () => {});"],
];

for (const [shape, marker, content] of allowedTests) {
  test(`allows ${shape}`, () => {
    assert.deepStrictEqual(hitLinesOf(content, marker), []);
  });
}

test('skips fake timers set up in lines already in the file', () => {
  const content = "test('sends the refund', async () => {\n  await new Promise(resolve => setTimeout(resolve, 100));\n});";
  assert.deepStrictEqual(findTestShapeProblems(content, '//', { existingLines: new Set(['vi.useFakeTimers();']) }), []);
});

test('skips a hit line that was already in the file', () => {
  assert.deepStrictEqual(findTestShapeProblems("it('test 2', () => {});", '//', { existingLines: new Set(["it('test 2', () => {});"]) }), []);
});

test('flags a python test numbered as a copy of another test in the write', () => {
  const content = 'def test_refund():\n    assert refund()\n\ndef test_refund_2():\n    assert refund()';
  assert.deepStrictEqual(hitLinesOf(content, '#'), [4]);
});

test('flags a python test numbered as a copy of a test already in the file', () => {
  const existingContent = 'def test_refund():\n    assert refund()';
  assert.deepStrictEqual(findTestShapeProblems('def test_refund_2():\n    assert refund()', '#', { existingContent }).map(hit => hit.line), [1]);
});

test('flags python tests numbered against each other', () => {
  const content = 'def test_refund_1():\n    assert refund()\n\ndef test_refund_2():\n    assert refund()';
  assert.deepStrictEqual(hitLinesOf(content, '#'), [1, 4]);
});

test('checks test files only', () => {
  assert.ok(checksTestShape('tests/test_refund.py', '#'));
  assert.ok(checksTestShape('src/refund.test.ts', '//'));
  assert.ok(!checksTestShape('src/refund.ts', '//'));
});

test('the guard denies a real wait under [tests]', () => {
  const reason = denialFor('src/refund.test.ts', "test('sends the refund', async () => {\n  await sleep(500);\n});");
  assert.match(reason ?? '', /\[tests\][\s\S]*useFakeTimers/);
});
