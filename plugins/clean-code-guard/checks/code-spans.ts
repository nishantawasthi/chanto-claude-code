import { lineNumberAt } from './source-text.ts';

type CodeHit = { line: number, text: string };

const CLOSER_BY_OPENER: Record<string, string> = { '(': ')', '[': ']', '{': '}' };
const OPENERS = new Set(Object.keys(CLOSER_BY_OPENER));
const CLOSERS = new Set(Object.values(CLOSER_BY_OPENER));

/** Reads code whose strings and comments are blanked; -1 when the bracket at `openIndex` is never closed. */
function closingIndexOf(code: string, openIndex: number): number {
  const opener = code[openIndex];
  const closer = CLOSER_BY_OPENER[opener];
  let depth = 0;

  for (let index = openIndex; index < code.length; index++) {
    if (code[index] === opener) depth++;
    if (code[index] === closer) depth--;
    if (depth === 0) return index;
  }
  return -1;
}

/** The colon that ends the Python statement header at `headerIndex`; -1 when there is none. */
function headerColonIndex(code: string, headerIndex: number): number {
  let depth = 0;

  for (let index = headerIndex; index < code.length; index++) {
    if (OPENERS.has(code[index])) depth++;
    if (CLOSERS.has(code[index])) depth--;
    if (code[index] === ':' && depth === 0) return index;
  }
  return -1;
}

function hitAt(content: string, offset: number, reason: string): CodeHit {
  const line = lineNumberAt(content, offset);
  return { line, text: `${content.split('\n')[line - 1].trim()} (${reason})` };
}

/** Line numbers are 1-based; a span whose lines all appear in `existingLines` was in the file before this write. */
function isPreexisting(content: string, startLine: number, endLine: number, existingLines: Set<string>): boolean {
  const spanLines = content.split('\n').slice(startLine - 1, endLine).map(line => line.trim()).filter(Boolean);
  return spanLines.every(trimmed => existingLines.has(trimmed));
}

function uniqueByLine(hits: CodeHit[]): CodeHit[] {
  const seenLines = new Set<number>();
  return hits.filter(hit => !seenLines.has(hit.line) && seenLines.add(hit.line)).sort((first, second) => first.line - second.line);
}

export type { CodeHit };

export { CLOSERS, OPENERS, closingIndexOf, headerColonIndex, hitAt, isPreexisting, uniqueByLine };
