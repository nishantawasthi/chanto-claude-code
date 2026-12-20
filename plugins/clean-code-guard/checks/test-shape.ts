import { isTestFile, stripNonCode } from './source-text.ts';
import { closingIndexOf, hitAt, isPreexisting, uniqueByLine } from './code-spans.ts';
import type { CodeHit } from './code-spans.ts';
import type { CommentMarker } from './source-text.ts';

const PYTHON_SLEEP = /\b(?:time|asyncio)\.sleep\s*\(\s*(\d*\.?\d+)\s*\)/g;
const SCRIPT_WAITS = [/\bawait\s+(?:sleep|delay)\s*\(\s*[\w$.]/g, /\.waitForTimeout\s*\(/g, /\bcy\.wait\s*\(\s*\d/g];
const NEW_PROMISE = /\bnew\s+Promise\s*(?:<[^>(]*>)?\s*\(/g;
const SET_TIMEOUT = /\bsetTimeout\s*\(/g;
const FAKE_TIMERS = /useFakeTimers|advanceTimers|runAllTimers|runOnlyPendingTimers/;

const PYTHON_TEST_DEF = /^[ \t]*(?:async\s+)?def\s+(test\w*)\s*\(/gm;
const NUMBERED_TEST_NAME = /^(test\w*?)_(\d{1,2})$/;
const GENERIC_NUMBERED_TEST_NAME = /^test_(?:(?:case|it|spec|scenario|example|test)_)?\d{1,2}$/;
const SCRIPT_TEST_TITLE = /(?<![\w$.])(test|it|describe)(?:\.(?:only|skip|concurrent|todo|failing))*\s*\(\s*(['"`])([^'"`\\\n]*)\2/g;
const WORDS_BEFORE_A_MEANINGFUL_NUMBER = new Set(['from', 'to', 'below', 'above', 'under', 'over', 'with', 'after', 'before', 'within', 'than', 'at', 'of', 'line', 'page', 'row', 'step', 'version', 'level', 'day', 'month', 'year']);
const NUMBERED_TITLE = /^(?:test|case|spec|it|scenario|example)[ _-]?\d+$/i;

function checksTestShape(filePath: string, marker: CommentMarker): boolean {
  return isTestFile(filePath) && (marker === '//' || marker === '#');
}

function pythonWaits(content: string, code: string): CodeHit[] {
  return [...code.matchAll(PYTHON_SLEEP)]
    .filter(sleep => Number(sleep[1]) > 0)
    .map(sleep => hitAt(content, sleep.index ?? 0, 'real wait'));
}

function scriptWaits(content: string, code: string): CodeHit[] {
  const directWaits = SCRIPT_WAITS.flatMap(wait => [...code.matchAll(wait)]).map(wait => wait.index ?? 0);
  const promisedTimeouts = [...code.matchAll(NEW_PROMISE)].flatMap(promise => {
    const openIndex = (promise.index ?? 0) + promise[0].length - 1;
    const closeIndex = closingIndexOf(code, openIndex);
    const executor = code.slice(openIndex, closeIndex < 0 ? code.length : closeIndex);
    return [...executor.matchAll(SET_TIMEOUT)].map(timeout => openIndex + (timeout.index ?? 0));
  });
  return [...directWaits, ...promisedTimeouts].map(offset => hitAt(content, offset, 'real wait'));
}

function pythonTestNamesIn(code: string): string[] {
  return [...code.matchAll(PYTHON_TEST_DEF)].map(match => match[1]);
}

/** A number that tells copies apart: the name is only a counting word, or its stem is also a test name, bare or numbered. */
function isCopyNumber(testName: string, testNames: string[]): boolean {
  if (GENERIC_NUMBERED_TEST_NAME.test(testName)) return true;

  const stem = testName.replace(NUMBERED_TEST_NAME, '$1');
  const wordBeforeNumber = stem.split('_').at(-1) ?? '';
  if (/^\d+$/.test(wordBeforeNumber) || WORDS_BEFORE_A_MEANINGFUL_NUMBER.has(wordBeforeNumber)) return false;

  return testNames.some(otherName => otherName !== testName && (otherName === stem || otherName.replace(NUMBERED_TEST_NAME, '$1') === stem));
}

function numberedTestNames(content: string, code: string, marker: CommentMarker, existingContent: string): CodeHit[] {
  if (marker === '#') {
    const testNames = [...pythonTestNamesIn(code), ...pythonTestNamesIn(stripNonCode(existingContent, marker))];
    return [...code.matchAll(PYTHON_TEST_DEF)]
      .filter(match => NUMBERED_TEST_NAME.test(match[1]) && isCopyNumber(match[1], testNames))
      .map(match => hitAt(content, match.index ?? 0, `numbered name ${match[1]}`));
  }

  return [...content.matchAll(SCRIPT_TEST_TITLE)]
    .filter(match => code.startsWith(match[1], match.index ?? 0) && NUMBERED_TITLE.test(match[3].trim()))
    .map(match => hitAt(content, match.index ?? 0, `numbered name '${match[3]}'`));
}

/** A script test file that uses fake timers anywhere, new text or old, may wait on timers; hits on lines in `existingLines` are skipped, and `existingContent` supplies the sibling test names of a numbered one. */
function findTestShapeProblems(content: string, marker: CommentMarker, { existingLines = new Set<string>(), existingContent = '' } = {}): CodeHit[] {
  const code = stripNonCode(content, marker);
  const usesFakeTimers = FAKE_TIMERS.test(content) || [...existingLines].some(line => FAKE_TIMERS.test(line));
  const waits = marker === '#' ? pythonWaits(content, code) : usesFakeTimers ? [] : scriptWaits(content, code);
  const hits = [...waits, ...numberedTestNames(content, code, marker, existingContent)];
  return uniqueByLine(hits.filter(hit => !isPreexisting(content, hit.line, hit.line, existingLines)));
}

export { checksTestShape, findTestShapeProblems };
