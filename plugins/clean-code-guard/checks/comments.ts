import { commentNotesOf, noteTextAt } from './comment-blocks.ts';
import { openWorkRuleOf } from './open-work.ts';
import { blankStringLiterals, normalizeCommentText } from './source-text.ts';
import { isLinkedUpstreamWorkaround } from './upstream-workaround.ts';
import type { CommentMarker } from './source-text.ts';

type SlopHit = { line: number, text: string, rule: string };
type CommentLine = { trimmed: string, commentText: string };
type CommentUnit = { firstLine: number, lines: CommentLine[] };
type SnippetPlace = { editedFile?: string, firstLine?: number | null };
type CommentContext = { line: string, noteText: string, nextCodeLine: string | undefined, isExampleCode: boolean };
type DenseComments = { line: number, commentCount: number, codeLineCount: number, allowance: number };

const DENSITY_FLOOR_LINES = 40;
const CODE_LINES_PER_COMMENT = 20;

const LICENSE_NOTICE = /\b(license|licence|copyright|spdx-license-identifier)\b/i;

const ALLOW = [
  /^#!/,
  LICENSE_NOTICE,
  /\b(eslint|oxlint|prettier|biome|tslint|stylelint)[-:]/i,
  /@ts-(ignore|expect-error|nocheck|check)\b/,
  /\bnoqa\b|type:\s*ignore|\bpylint:|\bruff:|\bmypy:|\bflake8:|\bnosec\b|\bpragma\b|\bnolint\b/i,
  /\b(istanbul|c8|v8) ignore\b|\bcoverage:|\bfmt:\s*(off|on)\b|\brustfmt::skip\b|#\[/i,
  /\bRFC\s?\d+\b/,
  /@(throws|deprecated|see|example|since|internal|remarks|template|typeparam|module|packageDocumentation)\b/,
];

const DENY: [string, RegExp][] = [
  ['changelog', /^(added|removed|updated|changed|fixed|refactored|moved|renamed|modified|improved|cleaned up|tweaked|per review|as requested|now uses?|no longer)(:|\s|$)|^new(:|$)/],
  ['banner', /^[=\-*#_~]{4,}/],
  ['banner', /^[-=*#~\s]*(section|imports?|exports?|types?|interfaces?|helpers?|utils?|utilities|constants?|handlers?|main|end of\b.*|start of\b.*|begin|end|setup|teardown|config(uration)?|state|props|methods|public|private|api|logic|variables|functions)[-=*#~\s]*$/],
  ['step marker', /^step\s*\d/],
  ['step marker', /^\d+[.)]\s/],
  ['placeholder', /\.\.\.\s*(rest|remaining|existing|other|more|etc)\b/],
  ['placeholder', /^(existing|unchanged|same as (before|above)|your code here|placeholder|implementation goes here|implement(ation)? here|rest of (the )?(code|file|function|logic)|remaining (code|logic))\b/],
  ['placeholder', /^\.\.\.$/],
  ['narration', /^(loop|iterate|check|fetch|get|set|call|return|create|initiali[sz]e|init|import|define|declare|parse|convert|compute|calculate|handle|process|validate|render|build|assign|store|save|load|read|write|print|log|send|open|close|start|run|execute|extract|filter|map|sort|find|increment|decrement|update|add|remove|delete|insert|append|push|pop|wait|sleep|retry|throw|catch|try|make|use|apply|format|clean|reset|clear|then|else|otherwise)(s|es|ing|ed)?\s+((through|over|across|to|from|into|out)\s+)?(the|a|an|all|each|every|this|our|user|users|data|result|results|value|values|item|items|list|array|response|request|error|errors|file|files|input|output|config|state|element|elements|key|keys|record|records|row|rows|id|ids|token|tokens|it|them|up|for|until|again|if|on)\b/],
  ['narration', /^(here |now |first |then |next |finally |so )?(we|let'?s|i|you)\s+(need|will|can|should|have|are|use|just|then|'ll|want|must|do|don'?t|start|create|call|check|loop|iterate|get|set|fetch|return|also|simply|only|try)\b/],
  ['narration', /^(this|the following|the above|below) (function|method|class|file|module|component|hook|variable|constant|block|loop|line|code|helper|util)\b/],
  ['narration', /^(helper|utility) (function|method|class|to)\b/],
];

const PUNCTUATION_ONLY = /^[{}()[\];,\s]+$/;
const SCRIPT_CODE_SHAPE = /^(?:(?:const|let|var)\s+[\w$[{]|(?:return|throw|await|yield)\b.*[;)]\s*$|(?:import|export)\s+(?:[{*]|.*\bfrom\b)|function\s*\*?\s*[\w$]*\s*\(|(?:if|for|while|switch|catch)\s*\(.*\)\s*\{?\s*$|class\s+[A-Z]\w*.*\{\s*$|(?:console|this|window|document|process)\.\w+|\}\s*(?:else|catch|finally)\b|[\w$.]+\s*=\s*[^=\s].*;\s*$|[\w$.]+\(.*\);?\s*$|<\/?[A-Z]\w*[\s>/])/;
const PYTHON_CODE_SHAPE = /^(?:(?:def|class)\s+\w+.*:\s*$|for\s+\w+(?:\s*,\s*\w+)*\s+in\s+.+:\s*$|(?:if|elif|while)\s+[^:]*[=<>!()[\].][^:]*:\s*$|else:\s*$|import\s+[\w.]+\s*$|from\s+[\w.]+\s+import\b|(?:return|raise|yield)\s+.*[)\]]\s*$|print\(|(?:self|cls)\.\w+|\w+(?:\.\w+)*\s*=\s*(?:[\w.]+\(|[[{'"]|\d+\s*$|[\w.]+\s*$)|\w+(?:\.\w+)*\(.*\)\s*$)/;
const CODE_SHAPE_BY_MARKER: Partial<Record<CommentMarker, RegExp>> = { '//': SCRIPT_CODE_SHAPE, '#': PYTHON_CODE_SHAPE };

const COMMENT_LINE_START: Record<CommentMarker, RegExp> = { '//': /^(\/\/|\/\*|\*|\{\/\*)/, '#': /^(#|"""|''')/, '--': /^--/ };
const SLASH_COMMENT_LINE_START = /^(\/\/|\/\*|\*)/;
const TRAILING_SLASH_COMMENT = /[\s;]\/\//;
const JSX_COMMENT = /\{\/\*\s?((?:(?!\*\/)[^\n])*?)\s*\*\/\}/g;

const STOP_WORDS = new Set(['the', 'a', 'an', 'this', 'that', 'of', 'to', 'for', 'by', 'and', 'or', 'with',
  'from', 'in', 'on', 'is', 'are', 'it', 'its', 'as', 'at', 'be', 'if', 'we', 'our', 'into', 'then',
  'return', 'returns', 'get', 'gets', 'set', 'sets', 'value', 'function', 'method', 'param', 'params',
  'given', 'using', 'new', 'current']);

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const STRING_CLOSER_TAIL = /^[)\]},;.%]+.*$/;
const TRIPLE_QUOTE = /"""|'''/g;

function hasSecondTripleQuote(line: string): boolean {
  return (line.match(TRIPLE_QUOTE) ?? []).length > 1;
}

function commentTextOf(line: string, marker: CommentMarker): string | null {
  const trimmed = line.trim();
  const escaped = escapeRegex(marker);
  const leadingMatch = trimmed.match(new RegExp('^' + escaped + '[/!]?\\s?(.*)$'));
  if (leadingMatch) return leadingMatch[1];

  if (marker === '//') {
    const jsxMatch = trimmed.match(/^\{\/\*\s?(.*?)\s*\*\/\}$/);
    if (jsxMatch) return jsxMatch[1];
    const blockMatch = trimmed.match(/^(\/\*\*?|\*\/?|\*)\s?(.*?)(\*\/)?$/);
    if (blockMatch && !/^\*\/$/.test(trimmed)) return blockMatch[2];
  }

  if (marker === '#') {
    const docstringMatch = trimmed.match(/^[rRuUbB]?("""|''')\s?(.*?)(?:"""|''')?$/);
    const isStringCloserLine = docstringMatch && STRING_CLOSER_TAIL.test(docstringMatch[2]) && !hasSecondTripleQuote(trimmed);
    if (docstringMatch && !isStringCloserLine) return docstringMatch[2];
  }

  const trailingMatch = line.match(new RegExp('[\\s;]' + escaped + '\\s*(.*)$'));
  return trailingMatch ? trailingMatch[1] : null;
}

/** JSX comments in braces on a line of code, up to a trailing `//` comment, which may mention one as text. */
function jsxCommentsOf(line: string): RegExpExecArray[] {
  const jsxComments: RegExpExecArray[] = [];
  let checkedUpTo = 0;

  for (const jsxComment of line.matchAll(JSX_COMMENT)) {
    if (TRAILING_SLASH_COMMENT.test(line.slice(checkedUpTo, jsxComment.index))) break;
    jsxComments.push(jsxComment);
    checkedUpTo = jsxComment.index + jsxComment[0].length;
  }
  return jsxComments;
}

/** Every comment on a line: a comment line, or each JSX comment in braces on a line of code and a trailing comment after the last one. */
function commentTextsOf(line: string, marker: CommentMarker): string[] {
  const isJsxCandidate = marker === '//' && !SLASH_COMMENT_LINE_START.test(line.trim());
  const jsxComments = isJsxCandidate ? jsxCommentsOf(line) : [];
  if (jsxComments.length === 0) {
    const commentText = commentTextOf(line, marker);
    return commentText === null ? [] : [commentText];
  }

  const lastJsxComment = jsxComments[jsxComments.length - 1];
  const trailingText = commentTextOf(line.slice(lastJsxComment.index + lastJsxComment[0].length), marker);
  const jsxCommentTexts = jsxComments.map(([, commentText]) => commentText);
  return trailingText === null ? jsxCommentTexts : [...jsxCommentTexts, trailingText];
}

/** The note is the whole comment the line belongs to, because a workaround may name its bug on one line and link to it on the next. */
function isAllowed(commentText: string, line: string, noteText: string): boolean {
  return ALLOW.some(pattern => pattern.test(commentText) || pattern.test(line)) || isLinkedUpstreamWorkaround(noteText);
}

function identifierTokens(codeLine: string): Set<string> {
  const tokens = new Set<string>();
  for (const identifier of codeLine.match(/[A-Za-z_$][A-Za-z0-9_$]*/g) || []) {
    for (const part of identifier.split(/[_$]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])/)) {
      if (part) tokens.add(part.toLowerCase().replace(/s$/, ''));
    }
  }
  return tokens;
}

function echoesNextCode(commentText: string, nextCodeLine: string | undefined): boolean {
  if (!nextCodeLine) return false;

  const words = [...new Set<string>(commentText.toLowerCase().replace(/@\w+/g, ' ').match(/[a-z][a-z0-9]*/g) || [])]
    .filter(word => !STOP_WORDS.has(word))
    .map(word => word.replace(/s$/, ''));
  if (words.length < 2) return false;

  const tokens = identifierTokens(nextCodeLine);
  return words.every(word => tokens.has(word));
}

function looksLikeCommentedOutCode(commentText: string, marker: CommentMarker): boolean {
  const trimmed = commentText.trim();
  if (trimmed.startsWith('@')) return false;
  if (PUNCTUATION_ONLY.test(trimmed)) return true;

  const codeShape = CODE_SHAPE_BY_MARKER[marker];
  return codeShape !== undefined && codeShape.test(trimmed);
}

function nextCodeLineAfter(lines: string[], index: number, marker: CommentMarker): string | undefined {
  let next = index + 1;
  while (next < lines.length && (lines[next].trim() === '' || commentTextOf(lines[next], marker) !== null)) next++;
  return lines[next];
}

function slopRuleOf(commentText: string, marker: CommentMarker, { line, noteText, nextCodeLine, isExampleCode }: CommentContext): string | null {
  const trimmed = commentText.trim();
  const text = normalizeCommentText(commentText);
  const openWorkRule = openWorkRuleOf(commentText, noteText);
  if (openWorkRule) return openWorkRule;

  if (isAllowed(commentText, line, noteText)) return null;
  if (!text && !/^[=\-*#_~]{4,}/.test(trimmed)) return null;

  const rule = DENY.find(([, pattern]) => pattern.test(text) || pattern.test(trimmed));
  if (rule) return rule[0];
  if (!isExampleCode && looksLikeCommentedOutCode(commentText, marker)) return 'commented-out code';
  if (echoesNextCode(text, nextCodeLine)) return 'restates the code below it';
  return null;
}

/** The content may be one edit of a file, which starts at firstLine of editedFile. */
function findSlop(content: string, marker: CommentMarker, { editedFile = content, firstLine = 1 }: SnippetPlace = {}): SlopHit[] {
  const originalLines = content.split('\n');
  const lines = blankStringLiterals(content, marker).split('\n');
  const notes = commentNotesOf(editedFile, marker);
  const firstNoteLine = firstLine ?? 1;
  const hits: SlopHit[] = [];
  let isInsideExample = false;
  let isInsideFence = false;
  let isInsideDoctest = false;

  for (const [index, line] of lines.entries()) {
    const commentTexts = commentTextsOf(line, marker);
    if (commentTexts.length === 0) {
      isInsideExample = false;
      continue;
    }

    const firstTrimmed = commentTexts[0].trim();
    if (/^@example\b/.test(firstTrimmed)) isInsideExample = true;
    else if (/^@\w+/.test(firstTrimmed) || line.includes('*/')) isInsideExample = false;
    if (firstTrimmed.startsWith('```')) isInsideFence = !isInsideFence;
    isInsideDoctest = firstTrimmed.startsWith('>>>') || (isInsideDoctest && firstTrimmed.startsWith('...'));

    const isExampleCode = isInsideExample || isInsideFence || isInsideDoctest;
    const nextCodeLine = nextCodeLineAfter(lines, index, marker);
    const rules = commentTexts
      .map(commentText => slopRuleOf(commentText, marker, { line, noteText: noteTextAt(notes, firstNoteLine + index, commentText), nextCodeLine, isExampleCode }))
      .filter(rule => rule !== null);
    hits.push(...rules.map(rule => ({ line: index + 1, text: originalLines[index].trim(), rule })));
  }
  return hits;
}

function commentUnitsOf(lines: string[], marker: CommentMarker): { units: CommentUnit[], codeLineCount: number } {
  const units: CommentUnit[] = [];
  let currentBlock: CommentUnit | null = null;
  let codeLineCount = 0;

  for (const [index, line] of lines.entries()) {
    const trimmed = line.trim();
    const commentLines = (trimmed === '' ? [] : commentTextsOf(line, marker)).map(commentText => ({ trimmed, commentText }));
    const hasCodeBesideJsxComment = trimmed.startsWith('{/*') && trimmed.replace(JSX_COMMENT, '').trim() !== '';
    const isCommentOnly = commentLines.length > 0 && COMMENT_LINE_START[marker].test(trimmed) && !hasCodeBesideJsxComment;

    if (isCommentOnly) {
      if (!currentBlock) units.push(currentBlock = { firstLine: index + 1, lines: [] });
      currentBlock.lines.push(...commentLines);
      continue;
    }

    currentBlock = null;
    if (trimmed === '') continue;
    codeLineCount++;
    units.push(...commentLines.map(commentLine => ({ firstLine: index + 1, lines: [commentLine] })));
  }
  return { units, codeLineCount };
}

/**
 * Reports one hit when a snippet of at least DENSITY_FLOOR_LINES code lines carries more than one comment per
 * CODE_LINES_PER_COMMENT lines. Allowlisted comments, docstrings, and comments that predate the write do not count.
 */
function findDenseComments(content: string, marker: CommentMarker, { existingLines = new Set<string>() } = {}): DenseComments[] {
  if ((process.env.CLEAN_CODE_DENSITY || '').toLowerCase() === 'off') return [];

  const { units, codeLineCount } = commentUnitsOf(blankStringLiterals(content, marker).split('\n'), marker);
  if (codeLineCount < DENSITY_FLOOR_LINES) return [];

  const countedUnits = units.filter(unit => {
    const isDocstring = /^(\/\*\*|"""|''')/.test(unit.lines[0].trimmed);
    const noteText = unit.lines.map(({ commentText }) => commentText).join('\n');
    const hasAllowedLine = unit.lines.some(({ trimmed, commentText }) => isAllowed(commentText, trimmed, noteText));
    const isPreexisting = unit.lines.every(({ trimmed }) => existingLines.has(trimmed));
    return !isDocstring && !hasAllowedLine && !isPreexisting;
  });

  const allowance = Math.floor(codeLineCount / CODE_LINES_PER_COMMENT);
  if (countedUnits.length <= allowance) return [];
  return [{ line: countedUnits[0].firstLine, commentCount: countedUnits.length, codeLineCount, allowance }];
}

export type { SlopHit };

export { findSlop, findDenseComments, isAllowed, LICENSE_NOTICE };
