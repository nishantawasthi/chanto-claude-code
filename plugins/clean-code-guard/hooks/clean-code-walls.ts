import type { ParsedMarker } from './clean-code-shared.ts';

type LineKind = 'statement' | 'blank' | 'scaffolding';
type StatementRun = { lines: string[], statementCount: number, firstLine: number, lastLine: number };
type Wall = { startLine: number, endLine: number, statementCount: number };

const WALL_MAX_RUN = 12;

const COMMENT_START: Record<ParsedMarker, RegExp> = { '//': /^(\/\/|\/\*|\*)/, '#': /^#/ };
const BARE_KEYWORD = /^(return|break|continue|pass|raise|yield|throw|await|debugger);?$/;
const ENDS_MID_EXPRESSION: Record<ParsedMarker, RegExp> = {
  '//': /[([,]$|=>$|[=*&|?:]$|(?<!\+)\+$|(?<!-)-$/,
  '#': /[([,\\]$|[=*&|+-]$/,
};
const CASE_LABEL = /^(case\s|default\s*:)/;
const PYTHON_BRANCH = /^(elif\b|else\s*:|except\b|finally\s*:)/;
const JSX_ATTRIBUTE_OR_BARE_WORD = /^[\w$-]+(=(\{.*|"[^"]*"|'[^']*'))?$/;

const SCAFFOLDING = [
  /^(import\b|export\s*[{*]|from\s+\S+\s+import\b|\}\s*from\b)/,
  /^[})\]>;,`]|^\/>/,
  /^(<|\{|\$\{)/,
  /,$/,
  CASE_LABEL,
  /^(\.|\?|:|&|\||\+)/,
  /^@/,
  /^(?:export\s+)?(?:default\s+)?(?:abstract\s+)?(?:async\s+)?(?:function\b|class\b|interface\b|enum\b|def\b|constructor\s*\()/,
  /^[\w$'"[\].-]+\??:\s/,
];

function countUnescaped(line: string, quote: string): number {
  let count = 0;
  for (let offset = 0; offset < line.length; offset++) {
    if (line[offset] === '\\') offset++;
    else if (line.startsWith(quote, offset)) {
      count++;
      offset += quote.length - 1;
    }
  }
  return count;
}

function isScaffolding(trimmed: string, marker: ParsedMarker): boolean {
  if (COMMENT_START[marker].test(trimmed)) return true;
  if (SCAFFOLDING.some(rule => rule.test(trimmed))) return true;
  if (marker === '#' && PYTHON_BRANCH.test(trimmed)) return true;
  return JSX_ATTRIBUTE_OR_BARE_WORD.test(trimmed) && !BARE_KEYWORD.test(trimmed);
}

function* classifiedLines(content: string, marker: ParsedMarker) {
  const multilineQuote = marker === '#' ? ['"""', "'''"] : ['`'];
  let openQuote: string | null = null;
  let previousTrimmed = '';
  let previousWasCaseLabel = false;

  for (const [index, line] of content.split('\n').entries()) {
    const trimmed = line.trim();
    const startsInsideString = openQuote !== null;

    for (const quote of multilineQuote) {
      const isToggled = countUnescaped(line, quote) % 2 === 1;
      if (isToggled && (openQuote === null || openQuote === quote)) openQuote = openQuote ? null : quote;
    }

    let kind: LineKind = 'statement';
    if (trimmed === '') kind = 'blank';
    else if (startsInsideString) kind = 'scaffolding';
    else if (isScaffolding(trimmed, marker)) kind = 'scaffolding';
    else if (ENDS_MID_EXPRESSION[marker].test(previousTrimmed) || previousWasCaseLabel) kind = 'scaffolding';

    yield { line: index + 1, trimmed, kind };
    previousTrimmed = trimmed;
    previousWasCaseLabel = CASE_LABEL.test(trimmed) && /:$/.test(trimmed);
  }
}

/**
 * Finds runs of at least WALL_MAX_RUN statements with no blank line between them.
 * A run whose lines all appear in `existingLines` predates this write and is not reported.
 */
function findWalls(content: string, marker: ParsedMarker, { existingLines = new Set<string>() } = {}): Wall[] {
  const walls: Wall[] = [];
  let run: StatementRun = { lines: [], statementCount: 0, firstLine: 0, lastLine: 0 };

  const closeRun = () => {
    const isPreexisting = run.lines.every(trimmed => existingLines.has(trimmed));
    if (run.statementCount >= WALL_MAX_RUN && !isPreexisting) {
      walls.push({ startLine: run.firstLine, endLine: run.lastLine, statementCount: run.statementCount });
    }
    run = { lines: [], statementCount: 0, firstLine: 0, lastLine: 0 };
  };

  for (const { line, trimmed, kind } of classifiedLines(content, marker)) {
    if (kind === 'blank') {
      closeRun();
      continue;
    }

    run.firstLine = run.firstLine || line;
    run.lastLine = line;
    run.lines.push(trimmed);
    if (kind === 'statement') run.statementCount++;
  }

  closeRun();
  return walls;
}

export { findWalls, WALL_MAX_RUN };
