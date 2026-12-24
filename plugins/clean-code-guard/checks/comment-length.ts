import path from 'path';
import { isAllowed } from './comments.ts';
import { commentBlocksOf } from './comment-blocks.ts';
import { commentMarkerFor } from './source-text.ts';
import { isBugReportLink } from './upstream-workaround.ts';
import type { CommentBlock } from './comment-blocks.ts';

type CommentRun = { firstLine: number, lines: string[], isLineComments: boolean };
type LongComment = { line: number, textLineCount: number };

const MAX_COMMENT_TEXT_LINES = 1;
const HAS_TEXT = /[\p{L}\p{N}]/u;
const DOC_COMMENT_OPENER = /^(\/\*\*(?!\/)|\/\/[/!]|--\s?\||---)/;
const DECLARATION_AFTER_DOC_COMMENT: Record<string, RegExp> = {
  '.go': /^(?:(?:func|type|var|const|package)\b|[A-Z]\w*(?:\s+(?!:=)[\w*[(]|\s*=)|[A-Z]\w*\(.*\)\s+[\w*[(])/,
  '.rb': /^(?:def|class|module|attr_\w+)\b|^[A-Z]\w*\s*=/,
};

function commentRunsOf(blocks: CommentBlock[]): CommentRun[] {
  const runs: CommentRun[] = [];

  for (const block of blocks) {
    const isLineComment = block.lines.length === 1;
    if (isLineComment && !block.isAloneOnItsLine) continue;

    const lastRun = runs[runs.length - 1];
    const continuesLastRun = isLineComment && lastRun?.isLineComments && lastRun.firstLine + lastRun.lines.length === block.firstLine;
    if (continuesLastRun) lastRun.lines.push(...block.lines);
    else runs.push({ firstLine: block.firstLine, lines: [...block.lines], isLineComments: isLineComment });
  }
  return runs;
}

function lineAfterRun(run: CommentRun, contentLines: string[], lineAfterSnippet: string): string {
  const nextIndex = run.firstLine - 1 + run.lines.length;
  const endsSnippet = nextIndex >= contentLines.length || (nextIndex === contentLines.length - 1 && contentLines[nextIndex] === '');
  return endsSnippet ? lineAfterSnippet : contentLines[nextIndex];
}

function isDocComment(run: CommentRun, contentLines: string[], filePath: string, lineAfterSnippet: string): boolean {
  if (DOC_COMMENT_OPENER.test(run.lines[0].trim())) return true;

  const declaration = DECLARATION_AFTER_DOC_COMMENT[path.extname(filePath).toLowerCase()];
  return declaration !== undefined && declaration.test(lineAfterRun(run, contentLines, lineAfterSnippet).trim());
}

function isFactWithItsBugReport(run: CommentRun): boolean {
  const textLines = run.lines.filter(line => HAS_TEXT.test(line));
  return textLines.length === MAX_COMMENT_TEXT_LINES + 1 && isBugReportLink(textLines[textLines.length - 1]);
}

function isExempt(run: CommentRun, contentLines: string[], existingLines: Set<string>): boolean {
  const fullLines = contentLines.slice(run.firstLine - 1, run.firstLine - 1 + run.lines.length).map(line => line.trim());
  const hasAllowedLine = run.lines.some((commentLine, index) => isAllowed(commentLine, fullLines[index], run.lines.join('\n')));
  const isPreexisting = fullLines.filter(Boolean).every(line => existingLines.has(line));
  return hasAllowedLine || isPreexisting || isFactWithItsBugReport(run);
}

/** Comments that run past one line of text, each reported once at its first line; docstrings belong to the docstring check. */
function findLongComments(content: string, filePath: string, { existingLines = new Set<string>(), lineAfterSnippet = '' } = {}): LongComment[] {
  const marker = commentMarkerFor(filePath);
  if (!marker) return [];

  const contentLines = content.split('\n');
  return commentRunsOf(commentBlocksOf(content, marker))
    .map(run => ({ run, textLineCount: run.lines.filter(line => HAS_TEXT.test(line)).length }))
    .filter(({ run, textLineCount }) => textLineCount > MAX_COMMENT_TEXT_LINES && !isDocComment(run, contentLines, filePath, lineAfterSnippet))
    .filter(({ run }) => !isExempt(run, contentLines, existingLines))
    .map(({ run, textLineCount }) => ({ line: run.firstLine, textLineCount }));
}

export { findLongComments };
