import { LICENSE_NOTICE } from './comments.ts';
import { commentRangesOf, lineNumberAt, stripNonCode, tripleQuotedRangesOf } from './source-text.ts';
import type { DocstringStyle, TextSpan } from './source-text.ts';

type DocstringBlock = { firstLine: number, lines: string[] };
type LongDocstring = { line: number, proseLineCount: number };
type DocstringContext = { existingLines?: Set<string>, isAtFileStart?: boolean, precedingLines?: string[] };

const MAX_DOCSTRING_PROSE_LINES = 2;

const JSDOC_OPENER = /^\/\*\*(\s|$)/;
const PYTHON_STRING_PREFIX = /^\s*[rRuU]?$/;
const PYTHON_DEFINITION_HEADER = /^(async\s+)?(def|class)\s/;
const PYTHON_HEADER_END = /:\s*(#.*)?$/;
const PYTHON_COMMENT_LINE = /^\s*#/;
const BRACKET_OPENERS = /[([{]/g;
const BRACKET_CLOSERS = /[)\]}]/g;
const DOCSTRING_DECORATION = /^[rRuU]?("""|''')|^\/\*\*|^\*\/|^\*|("""|''')$|\*\/$/g;
const LICENSE_DECLARATION = /\bcopyright\b|\bspdx-license-identifier\b|@licen[sc]e\b/i;
const PROSE_END = /^(@\w|```|>>>|:\w+[^:]*:|(Args|Arguments|Parameters|Returns?|Raises|Yields?|Examples?|Notes?|Attributes|Warns|See Also):)/;
const NUMPY_SECTION_TITLE = /^[A-Za-z][A-Za-z ]*$/;
const NUMPY_SECTION_UNDERLINE = /^-{3,}$/;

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

function headerStartIndex(bracketBalances: number[], headerEndIndex: number): number {
  let unclosedBrackets = 0;

  for (let index = headerEndIndex; index > 0; index--) {
    unclosedBrackets += bracketBalances[index];
    if (unclosedBrackets <= 0) return index;
  }
  return 0;
}

function endsDefinitionHeader(lines: string[], bracketBalances: number[], lineIndex: number): boolean {
  if (!PYTHON_HEADER_END.test(lines[lineIndex])) return false;
  return PYTHON_DEFINITION_HEADER.test(lines[headerStartIndex(bracketBalances, lineIndex)].trim());
}

function previousStatementLineIndex(lines: string[], lineIndex: number): number {
  for (let index = lineIndex - 1; index >= 0; index--) {
    if (lines[index].trim() !== '' && !PYTHON_COMMENT_LINE.test(lines[index])) return index;
  }
  return -1;
}

function isPythonDocstringPosition(lines: string[], bracketBalances: number[], lineIndex: number, isAtFileStart: boolean): boolean {
  const previousIndex = previousStatementLineIndex(lines, lineIndex);
  if (previousIndex < 0) return isAtFileStart;
  return endsDefinitionHeader(lines, bracketBalances, previousIndex);
}

function startsItsLine(content: string, offset: number): boolean {
  const lineStart = content.lastIndexOf('\n', offset - 1) + 1;
  return PYTHON_STRING_PREFIX.test(content.slice(lineStart, offset));
}

function pythonBlocksOf(content: string, context: DocstringContext): DocstringBlock[] {
  const { precedingLines = [], isAtFileStart = false } = context;
  const lines = [...precedingLines, ...content.split('\n')];
  const bracketBalances = stripNonCode(lines.join('\n'), '#').split('\n').map(bracketBalanceOf);

  return tripleQuotedRangesOf(content)
    .filter(range => startsItsLine(content, range.start))
    .map(range => blockOf(content, range))
    .filter(block => isPythonDocstringPosition(lines, bracketBalances, precedingLines.length + block.firstLine - 1, isAtFileStart));
}

function docstringBlocksOf(content: string, style: DocstringStyle, context: DocstringContext = {}): DocstringBlock[] {
  return style === 'python' ? pythonBlocksOf(content, context) : jsdocBlocksOf(content);
}

function textLinesOf(block: DocstringBlock): string[] {
  return block.lines.map(line => line.replace(DOCSTRING_DECORATION, '').trim()).filter(Boolean);
}

function startsNonProse(textLines: string[], index: number): boolean {
  const isNumpySection = NUMPY_SECTION_TITLE.test(textLines[index]) && NUMPY_SECTION_UNDERLINE.test(textLines[index + 1] ?? '');
  return PROSE_END.test(textLines[index]) || isNumpySection;
}

function proseLineCountOf(block: DocstringBlock): number {
  const textLines = textLinesOf(block);
  const proseEnd = textLines.findIndex((_, index) => startsNonProse(textLines, index));
  return proseEnd < 0 ? textLines.length : proseEnd;
}

function isLicenseNotice(block: DocstringBlock, isAtFileStart: boolean): boolean {
  const firstTextLine = textLinesOf(block)[0] ?? '';
  const isFileHeader = isAtFileStart && block.firstLine === 1;
  return LICENSE_DECLARATION.test(firstTextLine) || (isFileHeader && LICENSE_NOTICE.test(firstTextLine));
}

function isPreexisting(block: DocstringBlock, existingLines: Set<string>): boolean {
  return block.lines.filter(Boolean).every(line => existingLines.has(line));
}

/** Docstrings written in this snippet whose prose, before tags, sections and examples, runs past MAX_DOCSTRING_PROSE_LINES. */
function findLongDocstrings(content: string, style: DocstringStyle, context: DocstringContext = {}): LongDocstring[] {
  const { existingLines = new Set<string>(), isAtFileStart = false } = context;
  const blocks = docstringBlocksOf(content, style, context);

  return blocks
    .filter(block => !isPreexisting(block, existingLines) && !isLicenseNotice(block, isAtFileStart))
    .map(block => ({ line: block.firstLine, proseLineCount: proseLineCountOf(block) }))
    .filter(({ proseLineCount }) => proseLineCount > MAX_DOCSTRING_PROSE_LINES);
}

export type { DocstringBlock, DocstringContext };

export { docstringBlocksOf, findLongDocstrings, isPreexisting, MAX_DOCSTRING_PROSE_LINES, startsItsLine, textLinesOf };
