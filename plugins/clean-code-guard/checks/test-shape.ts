import { isTestFile, stripNonCode } from './source-text.ts';
import { closingIndexOf, hitAt, isPreexisting, uniqueByLine } from './code-spans.ts';
import type { CodeHit } from './code-spans.ts';
import type { CommentMarker } from './source-text.ts';

const PYTHON_SLEEP = /\b(?:time|asyncio)\.sleep\s*\(\s*(\d*\.?\d+)\s*\)/g;
const SCRIPT_WAITS = [/\bawait\s+(?:sleep|delay)\s*\(\s*[\w$.]/g, /\.waitForTimeout\s*\(/g, /\bcy\.wait\s*\(\s*\d/g];
const NEW_PROMISE = /\bnew\s+Promise\s*(?:<[^>(]*>)?\s*\(/g;
const SET_TIMEOUT = /\bsetTimeout\s*\(/g;
const FAKE_TIMERS = /useFakeTimers|advanceTimers|runAllTimers|runOnlyPendingTimers/;

const PYTHON_NUMBERED_TEST = /^[ \t]*(?:async\s+)?def\s+(test\w*?_\d{1,2})\s*\(/gm;
const WORDS_BEFORE_A_MEANINGFUL_NUMBER = new Set(['from', 'to', 'below', 'above', 'under', 'over', 'with', 'after', 'before', 'within', 'than', 'at', 'of', 'line', 'page', 'row', 'step', 'version', 'level', 'day', 'month', 'year']);
const SCRIPT_TEST_TITLE = /(?<![\w$.])(test|it|describe)(?:\.(?:only|skip|concurrent|todo|failing))*\s*\(\s*(['"`])([^'"`\\\n]*)\2/g;
const NUMBERED_TITLE = /^[A-Za-z_-]+ ?\d+$/;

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

function isCopyNumber(testName: string): boolean {
  const wordBeforeNumber = testName.split('_').at(-2) ?? '';
  return !/^\d+$/.test(wordBeforeNumber) && !WORDS_BEFORE_A_MEANINGFUL_NUMBER.has(wordBeforeNumber);
}

function numberedTestNames(content: string, code: string, marker: CommentMarker): CodeHit[] {
  if (marker === '#') {
    return [...code.matchAll(PYTHON_NUMBERED_TEST)]
      .filter(match => isCopyNumber(match[1]))
      .map(match => hitAt(content, match.index ?? 0, `numbered name ${match[1]}`));
  }

  return [...content.matchAll(SCRIPT_TEST_TITLE)]
    .filter(match => code.startsWith(match[1], match.index ?? 0) && NUMBERED_TITLE.test(match[3].trim()))
    .map(match => hitAt(content, match.index ?? 0, `numbered name '${match[3]}'`));
}

/** A script test file that uses fake timers anywhere, new text or old, may wait on timers; hits on lines in `existingLines` are skipped. */
function findTestShapeProblems(content: string, marker: CommentMarker, { existingLines = new Set<string>() } = {}): CodeHit[] {
  const code = stripNonCode(content, marker);
  const usesFakeTimers = FAKE_TIMERS.test(content) || [...existingLines].some(line => FAKE_TIMERS.test(line));
  const waits = marker === '#' ? pythonWaits(content, code) : usesFakeTimers ? [] : scriptWaits(content, code);
  const hits = [...waits, ...numberedTestNames(content, code, marker)];
  return uniqueByLine(hits.filter(hit => !isPreexisting(content, hit.line, hit.line, existingLines)));
}

export { checksTestShape, findTestShapeProblems };
