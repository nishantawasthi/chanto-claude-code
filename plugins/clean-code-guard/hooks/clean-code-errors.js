const { commentRangesOf, indentedBlockEndIndex, stripNonCode } = require('./clean-code-shared');

const EMPTY_CATCH_BLOCK = /\bcatch\s*(?:\([^)]*\))?\s*\{\s*\}/g;
const IGNORING_PROMISE_CATCH = /\.catch\(\s*(?:async\s*)?(?:\([^)]*\)|[\w$]+)\s*=>\s*(?:\{\s*\}|undefined\b|null\b)\s*\)/g;
const PYTHON_EXCEPT = /^(\s*)except\b[^:]*:(.*)$/;
const PYTHON_IGNORE_STATEMENT = /^(pass|\.\.\.)$/;

function lineNumberAt(content, offset) {
  return content.slice(0, offset).split('\n').length;
}

function holdsComment(commentRanges, start, end) {
  return commentRanges.some(range => range.start < end && range.end > start);
}

function isCommentOnlyLine({ content, commentRanges, lineStart, lineEnd }) {
  return commentRanges.some(range => range.start < lineEnd && range.end > lineStart
    && content.slice(lineStart, Math.max(range.start, lineStart)).trim() === '');
}

function openIndexOfBlockClosingAt(code, closeIndex) {
  let depth = 0;

  for (let index = closeIndex; index >= 0; index--) {
    if (code[index] === '}') depth++;
    if (code[index] === '{') depth--;
    if (depth === 0) return index;
  }
  return -1;
}

function isTryCatchClause(code, catchIndex) {
  const before = code.slice(0, catchIndex).trimEnd();
  if (!before.endsWith('}')) return false;

  const tryBlockOpenIndex = openIndexOfBlockClosingAt(before, before.length - 1);
  return /\btry\s*$/.test(before.slice(0, Math.max(tryBlockOpenIndex, 0)));
}

function scriptHandlerSpans(content) {
  const codeOnly = stripNonCode(content, '//');
  const emptyCatchBlocks = [...codeOnly.matchAll(EMPTY_CATCH_BLOCK)].filter(match => isTryCatchClause(codeOnly, match.index));
  const matches = [...emptyCatchBlocks, ...codeOnly.matchAll(IGNORING_PROMISE_CATCH)];
  return matches.map(match => ({ start: match.index, end: match.index + match[0].length }));
}

function lineOffsetsOf(lines) {
  const offsets = [];
  let offset = 0;

  for (const line of lines) {
    offsets.push(offset);
    offset += line.length + 1;
  }
  return offsets;
}

function isIgnoringBody(codeLines, exceptIndex, lastBodyIndex, inlineBody) {
  if (inlineBody) return PYTHON_IGNORE_STATEMENT.test(inlineBody);
  if (lastBodyIndex === exceptIndex) return false;

  return codeLines.slice(exceptIndex + 1, lastBodyIndex + 1)
    .map(line => line.trim())
    .filter(Boolean)
    .every(statement => PYTHON_IGNORE_STATEMENT.test(statement));
}

function pythonHandlerSpans(content) {
  const codeLines = stripNonCode(content, '#').split('\n');
  const lineOffsets = lineOffsetsOf(content.split('\n'));
  const spans = [];

  for (const [index, line] of codeLines.entries()) {
    const exceptMatch = line.match(PYTHON_EXCEPT);
    if (!exceptMatch) continue;

    const inlineBody = exceptMatch[2].trim();
    const lastBodyIndex = inlineBody ? index : indentedBlockEndIndex(codeLines, index, exceptMatch[1].length);
    if (!isIgnoringBody(codeLines, index, lastBodyIndex, inlineBody)) continue;

    spans.push({ start: lineOffsets[index], end: lineOffsets[lastBodyIndex] + codeLines[lastBodyIndex].length });
  }
  return spans;
}

const HANDLER_SPANS_BY_MARKER = { '//': scriptHandlerSpans, '#': pythonHandlerSpans };

/**
 * A handler with a comment in it, on its lines, or alone on the line directly above is not reported:
 * the comment states why ignoring the error is correct.
 * A handler whose lines all appear in `existingLines` predates this write and is not reported either.
 */
function findSwallowedErrors(content, marker, { existingLines = new Set() } = {}) {
  const handlerSpansOf = HANDLER_SPANS_BY_MARKER[marker];
  if (!handlerSpansOf) return [];

  const commentRanges = commentRangesOf(content, marker);
  const lines = content.split('\n');
  const lineOffsets = lineOffsetsOf(lines);
  const hits = [];

  for (const { start, end } of handlerSpansOf(content)) {
    const startLine = lineNumberAt(content, start);
    const endLine = lineNumberAt(content, end);
    const lineAboveIndex = startLine - 2;
    const isCommentAbove = lineAboveIndex >= 0 && isCommentOnlyLine({
      content, commentRanges, lineStart: lineOffsets[lineAboveIndex], lineEnd: lineOffsets[lineAboveIndex] + lines[lineAboveIndex].length,
    });
    const handlerLineStart = lineOffsets[startLine - 1];
    const handlerLineEnd = lineOffsets[endLine - 1] + lines[endLine - 1].length;
    if (isCommentAbove || holdsComment(commentRanges, handlerLineStart, handlerLineEnd)) continue;

    const handlerLines = lines.slice(startLine - 1, endLine).map(line => line.trim()).filter(Boolean);
    if (handlerLines.every(trimmed => existingLines.has(trimmed))) continue;

    hits.push({ line: startLine, text: lines[startLine - 1].trim() });
  }
  return hits.sort((first, second) => first.line - second.line);
}

module.exports = { findSwallowedErrors };
