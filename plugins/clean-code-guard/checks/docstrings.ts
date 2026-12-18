import { LICENSE_NOTICE } from './comments.ts';
import { commentRangesOf, lineNumberAt, tripleQuotedRangesOf } from './source-text.ts';
import type { DocstringStyle, TextSpan } from './source-text.ts';

type DocstringBlock = { firstLine: number, lines: string[] };
type LongDocstring = { line: number, proseLineCount: number };
type DocstringContext = { existingLines?: Set<string>, isAtFileStart?: boolean };

const MAX_DOCSTRING_PROSE_LINES = 2;

const JSDOC_OPENER = /^\/\*\*(\s|$)/;
const PYTHON_STRING_PREFIX = /^\s*[rRuU]?$/;
const PYTHON_DEFINITION_HEADER = /^(async\s+)?(def|class)\s/;
const PYTHON_HEADER_END = /:\s*(#.*)?$/;
const PYTHON_COMMENT_LINE = /^\s*#/;
const BRACKET_OPENERS = /[([{]/g;
const BRACKET_CLOSERS = /[)\]}]/g;
const DOCSTRING_DECORATION = /^[rRuU]?("""|''')|^\/\*\*|^\*\/|^\*|("""|''')$|\*\/$/g;
const PROSE_END = /^(@\w|```|>>>|(Args|Arguments|Parameters|Returns?|Raises|Yields?|Examples?):)/;

function blockOf(content: string, range: TextSpan): DocstringBlock {
  const lines = content.slice(range.start, range.end).split('\n').map(line => line.trim());
  return { firstLine: lineNumberAt(content, range.start), lines };
}

function jsdocBlocksOf(content: string): DocstringBlock[] {
  return commentRangesOf(content, '//')
    .filter(range => JSDOC_OPENER.test(content.slice(range.start, range.end)))
    .map(range => blockOf(content, range));
}

function bracketBalanceOf(line: string): number {
  return (line.match(BRACKET_CLOSERS) ?? []).length - (line.match(BRACKET_OPENERS) ?? []).length;
}

function headerStartIndex(lines: string[], headerEndIndex: number): number {
  let unclosedBrackets = 0;

  for (let index = headerEndIndex; index > 0; index--) {
    unclosedBrackets += bracketBalanceOf(lines[index]);
    if (unclosedBrackets <= 0) return index;
  }
  return 0;
}

function endsDefinitionHeader(lines: string[], lineIndex: number): boolean {
  if (!PYTHON_HEADER_END.test(lines[lineIndex])) return false;
  return PYTHON_DEFINITION_HEADER.test(lines[headerStartIndex(lines, lineIndex)].trim());
}

function previousStatementLineIndex(lines: string[], lineIndex: number): number {
  for (let index = lineIndex - 1; index >= 0; index--) {
    if (lines[index].trim() !== '' && !PYTHON_COMMENT_LINE.test(lines[index])) return index;
  }
  return -1;
}

function isPythonDocstringPosition(lines: string[], lineIndex: number, { isAtFileStart = false } = {}): boolean {
  const previousIndex = previousStatementLineIndex(lines, lineIndex);
  if (previousIndex < 0) return isAtFileStart;
  return endsDefinitionHeader(lines, previousIndex);
}

function startsItsLine(content: string, offset: number): boolean {
  const lineStart = content.lastIndexOf('\n', offset - 1) + 1;
  return PYTHON_STRING_PREFIX.test(content.slice(lineStart, offset));
}

function pythonBlocksOf(content: string, context: DocstringContext): DocstringBlock[] {
  const lines = content.split('\n');

  return tripleQuotedRangesOf(content)
    .filter(range => startsItsLine(content, range.start))
    .map(range => blockOf(content, range))
    .filter(block => isPythonDocstringPosition(lines, block.firstLine - 1, context));
}

function textLinesOf(block: DocstringBlock): string[] {
  return block.lines.map(line => line.replace(DOCSTRING_DECORATION, '').trim()).filter(Boolean);
}

function proseLineCountOf(block: DocstringBlock): number {
  const textLines = textLinesOf(block);
  const proseEnd = textLines.findIndex(line => PROSE_END.test(line));
  return proseEnd < 0 ? textLines.length : proseEnd;
}

function isLicenseNotice(block: DocstringBlock): boolean {
  return LICENSE_NOTICE.test(textLinesOf(block)[0] ?? '');
}

function isPreexisting(block: DocstringBlock, existingLines: Set<string>): boolean {
  return block.lines.filter(Boolean).every(line => existingLines.has(line));
}

/** Docstrings written in this snippet whose prose, before tags, sections and examples, runs past MAX_DOCSTRING_PROSE_LINES. */
function findLongDocstrings(content: string, style: DocstringStyle, context: DocstringContext = {}): LongDocstring[] {
  const { existingLines = new Set<string>() } = context;
  const blocks = style === 'python' ? pythonBlocksOf(content, context) : jsdocBlocksOf(content);

  return blocks
    .filter(block => !isPreexisting(block, existingLines) && !isLicenseNotice(block))
    .map(block => ({ line: block.firstLine, proseLineCount: proseLineCountOf(block) }))
    .filter(({ proseLineCount }) => proseLineCount > MAX_DOCSTRING_PROSE_LINES);
}

export { findLongDocstrings, MAX_DOCSTRING_PROSE_LINES };
