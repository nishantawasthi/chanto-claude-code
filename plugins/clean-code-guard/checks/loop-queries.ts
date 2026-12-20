import path from 'path';
import { indentedBlockEndIndex, isTestFile, stripNonCode } from './source-text.ts';
import { closingIndexOf, hitAt, isPreexisting, uniqueByLine } from './code-spans.ts';
import type { CodeHit } from './code-spans.ts';

type CodeSpan = { start: number, end: number };

const FOR_STATEMENT = /^([ \t]*)(?:async\s+)?for\b/gm;
const COMPREHENSION_FOR = /\bfor\b/g;
const MODEL_QUERY = /\b\w+\.objects\.\w+\s*\(/g;
const ROW_WRITE = /\.(?:save|delete)\s*\(/g;
const DJANGO_SIGN = /^\s*(?:from|import)\s+(?:django|rest_framework)\b|\.objects\./m;
const NON_ORM_RECEIVER = /\b(?:cache|requests|redis|storage|default_storage|session|plt|fig)\s*$/;
const LEN_OF_QUERYSET = /\blen\s*\(\s*(?:\w+\.objects\b|\w+_queryset\s*\))/g;
const QUERYSET_TRUTH_TEST = /^[ \t]*(?:el)?if\s+(?:not\s+)?\w+\.objects\.(?:filter|exclude|all)\s*\(/gm;
const OPENERS = new Set(['(', '[', '{']);
const CLOSERS = new Set([')', ']', '}']);

function checksQueries(filePath: string): boolean {
  return path.extname(filePath).toLowerCase() === '.py' && !isTestFile(filePath);
}

function headerColonIndex(code: string, forIndex: number): number {
  let depth = 0;

  for (let index = forIndex; index < code.length; index++) {
    if (OPENERS.has(code[index])) depth++;
    if (CLOSERS.has(code[index])) depth--;
    if (code[index] === ':' && depth === 0) return index;
  }
  return -1;
}

function forBodySpans(code: string): CodeSpan[] {
  const codeLines = code.split('\n');

  return [...code.matchAll(FOR_STATEMENT)].flatMap(statement => {
    const colonIndex = headerColonIndex(code, (statement.index ?? 0) + statement[0].length);
    if (colonIndex < 0) return [];

    const colonLineIndex = code.slice(0, colonIndex).split('\n').length - 1;
    const lastBodyIndex = indentedBlockEndIndex(codeLines, colonLineIndex, statement[1].length);
    const bodyEnd = codeLines.slice(0, lastBodyIndex + 1).join('\n').length;
    return [{ start: colonIndex + 1, end: bodyEnd }];
  });
}

function unclosedOpenerBefore(code: string, offset: number): number {
  let depth = 0;

  for (let index = offset - 1; index >= 0; index--) {
    if (CLOSERS.has(code[index])) depth++;
    if (OPENERS.has(code[index]) && depth-- === 0) return index;
  }
  return -1;
}

function comprehensionElementSpans(code: string): CodeSpan[] {
  const forStatementOffsets = new Set([...code.matchAll(FOR_STATEMENT)].map(statement => (statement.index ?? 0) + statement[0].length - 3));

  return [...code.matchAll(COMPREHENSION_FOR)]
    .filter(keyword => !forStatementOffsets.has(keyword.index ?? 0))
    .map(keyword => ({ start: unclosedOpenerBefore(code, keyword.index ?? 0), end: keyword.index ?? 0 }))
    .filter(({ start }) => start >= 0);
}

function rowQueriesIn(content: string, code: string, { start, end }: CodeSpan, isDjango: boolean): CodeHit[] {
  const rowQuery = isDjango ? new RegExp(`${ROW_WRITE.source}|${MODEL_QUERY.source}`, 'g') : MODEL_QUERY;
  return [...code.slice(start, end).matchAll(rowQuery)]
    .filter(query => !NON_ORM_RECEIVER.test(code.slice(0, start + (query.index ?? 0))))
    .map(query => hitAt(content, start + (query.index ?? 0), 'query in a loop'));
}

function queryCountsAndTruthTests(content: string, code: string): CodeHit[] {
  const lengths = [...code.matchAll(LEN_OF_QUERYSET)].map(match => hitAt(content, match.index ?? 0, 'len() of a queryset'));
  const truthTests = [...code.matchAll(QUERYSET_TRUTH_TEST)].filter(match => {
    const closeIndex = closingIndexOf(code, (match.index ?? 0) + match[0].length - 1);
    return closeIndex >= 0 && /^\s*:/.test(code.slice(closeIndex + 1));
  });
  return [...lengths, ...truthTests.map(match => hitAt(content, match.index ?? 0, 'queryset as a truth test'))];
}

/** A bare `.save(` or `.delete(` counts only in a Django file, seen in the new text or the existing file; hits on lines in `existingLines` are skipped. */
function findQueryMisuse(content: string, { existingLines = new Set<string>(), existingContent = '' } = {}): CodeHit[] {
  const code = stripNonCode(content, '#');
  const isDjango = DJANGO_SIGN.test(content) || DJANGO_SIGN.test(existingContent);
  const loopSpans = [...forBodySpans(code), ...comprehensionElementSpans(code)];
  const hits = [...loopSpans.flatMap(span => rowQueriesIn(content, code, span, isDjango)), ...queryCountsAndTruthTests(content, code)];
  return uniqueByLine(hits.filter(hit => !isPreexisting(content, hit.line, hit.line, existingLines)));
}

export { checksQueries, findQueryMisuse };
