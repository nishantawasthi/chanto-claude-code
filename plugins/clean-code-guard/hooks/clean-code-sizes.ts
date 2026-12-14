import { commentMarkerFor, commentRangesOf, indentedBlockEndIndex, isTestFile, stripNonCode } from './clean-code-shared.ts';
import type { CommentMarker } from './clean-code-shared.ts';

type FunctionHeader = { name: string, start: number, bodyOpen: number };
type FunctionSpan = { name: string, startIndex: number, endIndex: number };
type SizeHit = { line: number, subject: string, lineCount: number, limit: number };

const FILE_MAX_CODE_LINES = 500;
const FUNCTION_MAX_CODE_LINES = 50;

const GENERICS = '(?:<[^(){};]*>)?';

const FUNCTION_KEYWORD = new RegExp(`\\bfunction\\b\\s*\\*?\\s*([\\w$]*)\\s*${GENERICS}\\s*\\(`, 'g');
const ARROW_BLOCK_BODY = /=>\s*\{/g;
const METHOD_START = new RegExp(`^[ \\t]*(?:(?:public|private|protected|static|async|get|set|override|abstract)\\s+)*\\*?\\s*([\\w$]+)\\s*${GENERICS}\\s*\\(`, 'gm');
const CONTROL_KEYWORDS = new Set(['if', 'for', 'while', 'switch', 'catch', 'with', 'function', 'return', 'else']);

const ASSIGNED_NAME = /([\w$]+)\s*(?::[^=]*)?[=:]\s*(?:async\s*)?(?:\([^)]*\)|[\w$]+)?\s*$/;
const ASSIGNED_NAME_SEARCH_LENGTH = 500;

const REGEX_LITERAL = /(^|[(,=:[!&|?{};])(\s*)\/(?![/*])(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\\n[])+\/[a-z]*/gm;
const PYTHON_TRIPLE_QUOTE = /[rRuUbB]?("""|''')/g;
const TYPE_LITERAL_BRACE_CONTEXT = /(?:[:|&<,(\[=?]|=>|\b(?:is|asserts|extends|keyof|readonly))$/;
const PYTHON_DEF = /^(\s*)(?:async\s+)?def\s+(\w+)\s*\(/;
const ANONYMOUS = '(anonymous)';

type TextRange = { start: number, end: number };

function blankRanges(content: string, ranges: TextRange[]): string {
  let blanked = content;
  for (const { start, end } of ranges) {
    blanked = blanked.slice(0, start) + content.slice(start, end).replace(/[^\n]/g, ' ') + blanked.slice(end);
  }
  return blanked;
}

function isAloneOnItsLines(content: string, { start, end }: TextRange): boolean {
  const lineStart = content.lastIndexOf('\n', start - 1) + 1;
  const lineEnd = content.indexOf('\n', end);
  const textAfter = content.slice(end, lineEnd < 0 ? content.length : lineEnd);

  return content.slice(lineStart, start).trim() === '' && textAfter.trim() === '';
}

// Strings are paired in order from the top, so the closing quotes of an assigned string are never read as the opening of a bare one.
function pythonBareStringRangesOf(content: string): TextRange[] {
  const tripleQuote = new RegExp(PYTHON_TRIPLE_QUOTE);
  const bareStrings: TextRange[] = [];

  for (let opener = tripleQuote.exec(content); opener; opener = tripleQuote.exec(content)) {
    const closeIndex = content.indexOf(opener[1], tripleQuote.lastIndex);
    if (closeIndex < 0) break;

    const quotedString = { start: opener.index, end: closeIndex + opener[1].length };
    if (isAloneOnItsLines(content, quotedString)) bareStrings.push(quotedString);
    tripleQuote.lastIndex = quotedString.end;
  }
  return bareStrings;
}

function blankBareStrings(content: string, marker: CommentMarker): string {
  return marker === '#' ? blankRanges(content, pythonBareStringRangesOf(content)) : content;
}

function codeLineFlagsOf(content: string, marker: CommentMarker): boolean[] {
  return blankBareStrings(blankRanges(content, commentRangesOf(content, marker)), marker).split('\n').map(line => line.trim() !== '');
}

function countCodeLines(codeLineFlags: boolean[], startIndex: number, endIndex: number): number {
  return codeLineFlags.slice(startIndex, endIndex + 1).filter(Boolean).length;
}

function isBrace(code: string, index: number, brace: string): boolean {
  return code[index] === brace && code[index - 1] !== '\\';
}

function matchingCloseIndex(code: string, openIndex: number, open: string, close: string): number {
  let depth = 0;

  for (let index = openIndex; index < code.length; index++) {
    if (isBrace(code, index, open)) depth++;
    if (isBrace(code, index, close)) depth--;
    if (depth === 0) return index;
  }
  return -1;
}

function lineIndexAt(code: string, offset: number): number {
  return code.slice(0, offset).split('\n').length - 1;
}

function assignedNameBefore(code: string, offset: number): string {
  const lineBefore = code.slice(Math.max(code.lastIndexOf('\n', offset - 1) + 1, offset - ASSIGNED_NAME_SEARCH_LENGTH), offset);
  const nameMatch = lineBefore.match(ASSIGNED_NAME);
  return nameMatch ? nameMatch[1] : ANONYMOUS;
}

function isTypeLiteralBrace(code: string, braceIndex: number): boolean {
  const before = code.slice(Math.max(0, braceIndex - 20), braceIndex).trimEnd();
  return TYPE_LITERAL_BRACE_CONTEXT.test(before);
}

function bodyOpenAfterReturnType(code: string, colonIndex: number): number {
  let index = colonIndex + 1;

  while (index < code.length) {
    if (code[index] === ';' || code[index] === '}') return -1;
    if (code[index] !== '{') {
      index++;
      continue;
    }

    if (!isTypeLiteralBrace(code, index)) return index;

    const typeLiteralClose = matchingCloseIndex(code, index, '{', '}');
    if (typeLiteralClose < 0) return -1;
    index = typeLiteralClose + 1;
  }
  return -1;
}

function bodyOpenAfterParameters(code: string, parameterOpenIndex: number): number {
  const parameterCloseIndex = matchingCloseIndex(code, parameterOpenIndex, '(', ')');
  if (parameterCloseIndex < 0) return -1;

  const nextIndex = parameterCloseIndex + 1 + code.slice(parameterCloseIndex + 1).search(/\S|$/);
  if (code[nextIndex] === '{') return nextIndex;
  return code[nextIndex] === ':' ? bodyOpenAfterReturnType(code, nextIndex) : -1;
}

function blankRegexLiterals(code: string): string {
  return code.replace(REGEX_LITERAL, (text: string, lead: string, space: string) => lead + space + text.slice(lead.length + space.length).replace(/[^\n]/g, ' '));
}

function scriptFunctionHeaders(code: string): FunctionHeader[] {
  const headers: FunctionHeader[] = [];

  for (const match of code.matchAll(FUNCTION_KEYWORD)) {
    const name = match[1] || assignedNameBefore(code, match.index);
    headers.push({ name, start: match.index, bodyOpen: bodyOpenAfterParameters(code, match.index + match[0].length - 1) });
  }

  for (const match of code.matchAll(ARROW_BLOCK_BODY)) {
    headers.push({ name: assignedNameBefore(code, match.index), start: match.index, bodyOpen: match.index + match[0].length - 1 });
  }

  for (const match of code.matchAll(METHOD_START)) {
    if (CONTROL_KEYWORDS.has(match[1])) continue;
    const bodyOpen = bodyOpenAfterParameters(code, match.index + match[0].length - 1);
    headers.push({ name: match[1], start: match.index + match[0].search(/\S/), bodyOpen });
  }
  return headers;
}

function scriptFunctionSpans(content: string): FunctionSpan[] {
  const code = blankRegexLiterals(stripNonCode(content, '//'));
  const spansByBodyOpen = new Map<number, FunctionSpan>();

  for (const { name, start, bodyOpen } of scriptFunctionHeaders(code)) {
    const bodyClose = bodyOpen < 0 ? -1 : matchingCloseIndex(code, bodyOpen, '{', '}');
    if (bodyClose < 0 || spansByBodyOpen.has(bodyOpen)) continue;
    spansByBodyOpen.set(bodyOpen, { name, startIndex: lineIndexAt(code, start), endIndex: lineIndexAt(code, bodyClose) });
  }
  return [...spansByBodyOpen.values()];
}

function signatureEndIndex(codeLines: string[], defIndex: number): number {
  let depth = 0;

  for (let index = defIndex; index < codeLines.length; index++) {
    depth += (codeLines[index].match(/[([{]/g) || []).length - (codeLines[index].match(/[)\]}]/g) || []).length;
    if (depth <= 0) return index;
  }
  return defIndex;
}

function pythonFunctionSpans(content: string): FunctionSpan[] {
  const codeLines = stripNonCode(content, '#').split('\n');
  const spans: FunctionSpan[] = [];

  for (const [index, line] of codeLines.entries()) {
    const defMatch = line.match(PYTHON_DEF);
    if (!defMatch) continue;

    const bodyEndIndex = indentedBlockEndIndex(codeLines, signatureEndIndex(codeLines, index), defMatch[1].length);
    spans.push({ name: defMatch[2], startIndex: index, endIndex: bodyEndIndex });
  }
  return spans;
}

const FUNCTION_SPANS_BY_MARKER: Partial<Record<CommentMarker, (content: string) => FunctionSpan[]>> = { '//': scriptFunctionSpans, '#': pythonFunctionSpans };

/**
 * Hits for a file past FILE_MAX_CODE_LINES and for each function past FUNCTION_MAX_CODE_LINES.
 * Test files are exempt from both, because describe blocks are long by nature. Only lines holding code count; blank and comment-only lines do not.
 * A nested function counts on its own and inside its parent.
 */
function findOversized(filePath: string, content: string): SizeHit[] {
  const marker = commentMarkerFor(filePath);
  const functionSpansOf = marker === null ? undefined : FUNCTION_SPANS_BY_MARKER[marker];
  if (marker === null || !functionSpansOf || isTestFile(filePath)) return [];

  const codeLineFlags = codeLineFlagsOf(content, marker);
  const hits: SizeHit[] = [];

  const fileLineCount = countCodeLines(codeLineFlags, 0, codeLineFlags.length - 1);
  if (fileLineCount > FILE_MAX_CODE_LINES) {
    hits.push({ line: 1, subject: 'file', lineCount: fileLineCount, limit: FILE_MAX_CODE_LINES });
  }

  for (const { name, startIndex, endIndex } of functionSpansOf(content)) {
    const lineCount = countCodeLines(codeLineFlags, startIndex, endIndex);
    if (lineCount <= FUNCTION_MAX_CODE_LINES) continue;
    hits.push({ line: startIndex + 1, subject: `function ${name}`, lineCount, limit: FUNCTION_MAX_CODE_LINES });
  }
  return hits.sort((first, second) => first.line - second.line);
}

export { findOversized, FILE_MAX_CODE_LINES, FUNCTION_MAX_CODE_LINES };
