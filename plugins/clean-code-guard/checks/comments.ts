import { blankStringLiterals } from './source-text.ts';
import type { CommentMarker } from './source-text.ts';

type SlopHit = { line: number, text: string, rule: string };
type CommentLine = { trimmed: string, commentText: string };
type CommentUnit = { firstLine: number, lines: CommentLine[] };
type DenseComments = { line: number, commentCount: number, codeLineCount: number, allowance: number };

const DENSITY_FLOOR_LINES = 40;
const CODE_LINES_PER_COMMENT = 20;

const ALLOW = [
  /^#!/,
  /\b(license|licence|copyright|spdx-license-identifier)\b/i,
  /\b(eslint|oxlint|prettier|biome|tslint|stylelint)[-:]/i,
  /@ts-(ignore|expect-error|nocheck|check)\b/,
  /\bnoqa\b|type:\s*ignore|\bpylint:|\bruff:|\bmypy:|\bflake8:|\bnosec\b|\bpragma\b|\bnolint\b/i,
  /\b(istanbul|c8|v8) ignore\b|\bcoverage:|\bfmt:\s*(off|on)\b|\brustfmt::skip\b|#\[/i,
  /https?:\/\/|\bRFC\s?\d+\b/,
  /\b(TODO|FIXME|HACK|XXX)\b\s*(\(\w[\w.@-]*\)|.*(#\d+|\b[A-Z][A-Z0-9]+-\d+\b|@\w+))/,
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
  ['ownerless todo', /^@?(todo|fixme|hack|xxx)\b/],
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

const STOP_WORDS = new Set(['the', 'a', 'an', 'this', 'that', 'of', 'to', 'for', 'by', 'and', 'or', 'with',
  'from', 'in', 'on', 'is', 'are', 'it', 'its', 'as', 'at', 'be', 'if', 'we', 'our', 'into', 'then',
  'return', 'returns', 'get', 'gets', 'set', 'sets', 'value', 'function', 'method', 'param', 'params',
  'given', 'using', 'new', 'current']);

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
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
    if (docstringMatch) return docstringMatch[2];
  }

  const trailingMatch = line.match(new RegExp('\\s' + escaped + '\\s+(.*)$'));
  return trailingMatch ? trailingMatch[1] : null;
}

function normalize(text: string): string {
  return text.replace(/^[\s*\/!#\-=~>|:]+/, '').trim().toLowerCase();
}

function isAllowed(commentText: string, line: string): boolean {
  return ALLOW.some(pattern => pattern.test(commentText) || pattern.test(line));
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

function findSlop(content: string, marker: CommentMarker): SlopHit[] {
  const originalLines = content.split('\n');
  const lines = blankStringLiterals(content, marker).split('\n');
  const hits: SlopHit[] = [];
  let isInsideExample = false;
  let isInsideFence = false;
  let isInsideDoctest = false;

  for (const [index, line] of lines.entries()) {
    const raw = commentTextOf(line, marker);
    if (raw === null) {
      isInsideExample = false;
      continue;
    }

    const rawTrimmed = raw.trim();
    if (/^@example\b/.test(rawTrimmed)) isInsideExample = true;
    else if (/^@\w+/.test(rawTrimmed) || line.includes('*/')) isInsideExample = false;
    if (rawTrimmed.startsWith('```')) isInsideFence = !isInsideFence;
    isInsideDoctest = rawTrimmed.startsWith('>>>') || (isInsideDoctest && rawTrimmed.startsWith('...'));
    if (isAllowed(raw, line)) continue;

    const text = normalize(raw);
    if (!text && !/^[=\-*#_~]{4,}/.test(rawTrimmed)) continue;

    const rule = DENY.find(([, pattern]) => pattern.test(text) || pattern.test(rawTrimmed));
    const isExampleCode = isInsideExample || isInsideFence || isInsideDoctest;
    let ruleName = rule && rule[0];
    if (!ruleName && !isExampleCode && looksLikeCommentedOutCode(raw, marker)) ruleName = 'commented-out code';
    if (!ruleName && echoesNextCode(text, nextCodeLineAfter(lines, index, marker))) ruleName = 'restates the code below it';
    if (ruleName) hits.push({ line: index + 1, text: originalLines[index].trim(), rule: ruleName });
  }
  return hits;
}

function commentUnitsOf(lines: string[], marker: CommentMarker): { units: CommentUnit[], codeLineCount: number } {
  const units: CommentUnit[] = [];
  let currentBlock: CommentUnit | null = null;
  let codeLineCount = 0;

  for (const [index, line] of lines.entries()) {
    const trimmed = line.trim();
    const commentText = trimmed === '' ? null : commentTextOf(line, marker);
    const isCommentOnly = commentText !== null && COMMENT_LINE_START[marker].test(trimmed);

    if (isCommentOnly) {
      if (!currentBlock) units.push(currentBlock = { firstLine: index + 1, lines: [] });
      currentBlock.lines.push({ trimmed, commentText });
      continue;
    }

    currentBlock = null;
    if (trimmed === '') continue;
    codeLineCount++;
    if (commentText !== null) units.push({ firstLine: index + 1, lines: [{ trimmed, commentText }] });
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
    const hasAllowedLine = unit.lines.some(({ trimmed, commentText }) => isAllowed(commentText, trimmed));
    const isPreexisting = unit.lines.every(({ trimmed }) => existingLines.has(trimmed));
    return !isDocstring && !hasAllowedLine && !isPreexisting;
  });

  const allowance = Math.floor(codeLineCount / CODE_LINES_PER_COMMENT);
  if (countedUnits.length <= allowance) return [];
  return [{ line: countedUnits[0].firstLine, commentCount: countedUnits.length, codeLineCount, allowance }];
}

export { findSlop, findDenseComments };
