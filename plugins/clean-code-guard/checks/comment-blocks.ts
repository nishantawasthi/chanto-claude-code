import { startsItsLine } from './docstrings.ts';
import { commentRangesOf, lineNumberAt, tripleQuotedRangesOf } from './source-text.ts';
import type { CommentMarker, TextSpan } from './source-text.ts';

type CommentBlock = { firstLine: number, lines: string[], isAloneOnItsLine: boolean };

const DASH_LITERAL_OR_COMMENT = /'(?:''|\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|--[^\n]*/g;
const SHEBANG = /^#!/;
const HEREDOC_OPENER = /<<[-~]?[ \t]*(['"]?)([A-Za-z_]\w*)\1/g;
const ONLY_JSX_BRACE_BEFORE = /^\s*\{?\s*$/;
const ONLY_JSX_BRACE_AFTER = /^\s*\}?\s*$/;

function dashCommentRangesOf(content: string): TextSpan[] {
  return [...content.matchAll(DASH_LITERAL_OR_COMMENT)]
    .filter(([text]) => text.startsWith('--'))
    .map(match => ({ start: match.index, end: match.index + match[0].length }));
}

function heredocBodyRangesOf(content: string): TextSpan[] {
  const bodies: TextSpan[] = [];

  for (const opener of content.matchAll(HEREDOC_OPENER)) {
    const bodyStart = content.indexOf('\n', opener.index) + 1;
    const terminator = new RegExp(`^[ \\t]*${opener[2]}[ \\t]*$`, 'm').exec(content.slice(bodyStart));
    if (bodyStart > 0 && terminator) bodies.push({ start: bodyStart, end: bodyStart + terminator.index });
  }
  return bodies;
}

function rangesOf(content: string, marker: CommentMarker): TextSpan[] {
  if (marker === '--') return dashCommentRangesOf(content);

  const heredocBodies = marker === '#' ? heredocBodyRangesOf(content) : [];
  const isInHeredoc = (range: TextSpan) => heredocBodies.some(body => range.start >= body.start && range.start < body.end);
  return commentRangesOf(content, marker).filter(range => (range.start > 0 || !SHEBANG.test(content)) && !isInHeredoc(range));
}

function isAloneOnItsLine(content: string, range: TextSpan): boolean {
  const lineStart = content.lastIndexOf('\n', range.start - 1) + 1;
  const lineEnd = content.indexOf('\n', range.end);
  const textAfter = content.slice(range.end, lineEnd < 0 ? content.length : lineEnd);
  return ONLY_JSX_BRACE_BEFORE.test(content.slice(lineStart, range.start)) && ONLY_JSX_BRACE_AFTER.test(textAfter);
}

function blockOf(content: string, range: TextSpan): CommentBlock {
  return {
    firstLine: lineNumberAt(content, range.start),
    lines: content.slice(range.start, range.end).split('\n'),
    isAloneOnItsLine: isAloneOnItsLine(content, range),
  };
}

/** Every comment in source order; a shebang and a comment marker inside a string are not comments. */
function commentBlocksOf(content: string, marker: CommentMarker): CommentBlock[] {
  return rangesOf(content, marker).map(range => blockOf(content, range));
}

/** Triple-quoted strings that stand alone as a statement, which is where a docstring or a comment in a string sits. */
function standaloneStringBlocksOf(content: string): CommentBlock[] {
  return tripleQuotedRangesOf(content)
    .filter(range => startsItsLine(content, range.start))
    .map(range => blockOf(content, range));
}

export type { CommentBlock };

export { commentBlocksOf, standaloneStringBlocksOf };
