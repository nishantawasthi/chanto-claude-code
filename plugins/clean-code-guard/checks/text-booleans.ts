import { commentRangesOf, indentedBlockEndIndex, isTestFile, lineNumberAt, stringLiteralRangesOf } from './source-text.ts';
import { isPreexisting, uniqueByLine } from './code-spans.ts';
import type { CodeHit } from './code-spans.ts';
import type { CommentMarker, TextSpan } from './source-text.ts';

type LiteralGroup = { start: number, end: number, values: string[] };
type LiteralSkeleton = { skeleton: string, valueAt: Map<number, string> };
type ClassBody = { lines: string[], lineOffsets: number[], headerIndex: number, bodyEndIndex: number };

const YES_NO_PAIRS = new Set(['yes/no', 'y/n', 'true/false', 'on/off', 'はい/いいえ', 'あり/なし', '有/無']
  .map(pair => pair.split('/').sort().join('/')));

const LITERAL_MARK = '\x01';
const LITERAL = String.raw`\x01`;
const UNION = new RegExp(String.raw`(?:\|\s*)?${LITERAL}(?:\s*\|\s*${LITERAL})+`, 'g');
const LIST = new RegExp(String.raw`[[(]\s*${LITERAL}(?:\s*,\s*${LITERAL})+\s*,?\s*[\])]`, 'g');
const PAIR = String.raw`[[(]\s*${LITERAL}\s*,\s*${LITERAL}\s*[\])]`;
const PAIR_LIST = new RegExp(String.raw`[[(]\s*${PAIR}(?:\s*,\s*${PAIR})+\s*,?\s*[\])]`, 'g');
const SQL_VALUE_LIST = /\b(?:IN|ENUM)\s*\(\s*'[^'\n]*'(?:\s*,\s*'[^'\n]*')+\s*\)/gi;
const SQL_VALUE = /'([^'\n]*)'/g;

const OPERAND_BEFORE_PIPE = /(?:^|[=:(<,[])$/;
const CALL_BEFORE_PAREN = /[\w$)\]]\s*$/;
const PYTHON_MEMBERSHIP_TEST = /\bin\s*$/;
const SCRIPT_MEMBERSHIP_TEST = /^\s*\.\s*(?:includes|indexOf)\s*\(/;
const CHOICES_CLASS = /^([ \t]*)class\s+\w+\s*\(([^)]*)\)\s*:/;
const CHOICES_BASE = /Choices\b|Enum\b/;
const CHOICES_MEMBER = /^[ \t]+([A-Z][A-Z0-9_]*)\s*=\s*(\S?)/;

function isYesNoPair(values: string[]): boolean {
  const distinctValues = [...new Set(values.map(value => value.trim().toLowerCase()))];
  return YES_NO_PAIRS.has(distinctValues.sort().join('/'));
}

function literalValueOf(literal: string): string {
  const quoteLength = /^('''|""")/.test(literal) ? 3 : 1;
  return literal.slice(quoteLength, -quoteLength);
}

function blankSpan(characters: string[], { start, end }: TextSpan): void {
  for (let index = start; index < end; index++) {
    if (characters[index] !== '\n') characters[index] = ' ';
  }
}

/** Comments become spaces and each string literal a mark at its first character, so offsets are kept. */
function skeletonOf(content: string, marker: CommentMarker): LiteralSkeleton {
  const characters = content.split('');
  const valueAt = new Map<number, string>();

  for (const comment of commentRangesOf(content, marker)) blankSpan(characters, comment);
  for (const literal of stringLiteralRangesOf(content, marker)) {
    blankSpan(characters, literal);
    characters[literal.start] = LITERAL_MARK;
    valueAt.set(literal.start, literalValueOf(content.slice(literal.start, literal.end)));
  }
  return { skeleton: characters.join(''), valueAt };
}

function literalValuesIn({ valueAt }: LiteralSkeleton, start: number, text: string): string[] {
  return [...text.matchAll(new RegExp(LITERAL, 'g'))].map(mark => valueAt.get(start + (mark.index ?? 0)) ?? '');
}

function isWholeUnion(skeleton: string, start: number, end: number): boolean {
  const before = skeleton.slice(0, start).trimEnd();
  const isAfterMember = skeleton[start] === '|' && !OPERAND_BEFORE_PIPE.test(before);
  return !isAfterMember && !skeleton.slice(end).trimStart().startsWith('|');
}

function isCodeList(skeleton: string, start: number, end: number, marker: CommentMarker): boolean {
  const before = skeleton.slice(0, start);
  if (skeleton[start] === '(' && CALL_BEFORE_PAREN.test(before)) return false;
  if (marker === '#') return !PYTHON_MEMBERSHIP_TEST.test(before);
  return !SCRIPT_MEMBERSHIP_TEST.test(skeleton.slice(end));
}

function inlineGroupsOf(literals: LiteralSkeleton, marker: CommentMarker): LiteralGroup[] {
  const { skeleton } = literals;
  const groupOf = (match: RegExpMatchArray) => {
    const start = match.index ?? 0;
    return { start, end: start + match[0].length, values: literalValuesIn(literals, start, match[0]) };
  };
  const unions = [...skeleton.matchAll(UNION)].map(groupOf).filter(({ start, end }) => isWholeUnion(skeleton, start, end));
  const lists = [...skeleton.matchAll(LIST)].map(groupOf).filter(({ start, end }) => isCodeList(skeleton, start, end, marker));
  const choicePairs = [...skeleton.matchAll(PAIR_LIST)].map(groupOf)
    .map(group => ({ ...group, values: group.values.filter((_, index) => index % 2 === 0) }));
  return [...unions, ...lists, ...choicePairs];
}

/** A member without a string value, such as `YES = 1`, counts by its name. */
function choicesMemberValues(literals: LiteralSkeleton, { lines, lineOffsets, headerIndex, bodyEndIndex }: ClassBody): string[] {
  const values: string[] = [];

  for (let index = headerIndex + 1; index <= bodyEndIndex; index++) {
    const member = lines[index].match(CHOICES_MEMBER);
    if (!member) continue;

    const valueOffset = lineOffsets[index] + (member.index ?? 0) + member[0].length - 1;
    values.push(member[2] === LITERAL_MARK ? literals.valueAt.get(valueOffset) ?? '' : member[1]);
  }
  return values;
}

function lineOffsetsOf(lines: string[]): number[] {
  let offset = 0;
  return lines.map(line => {
    const lineStart = offset;
    offset += line.length + 1;
    return lineStart;
  });
}

function choicesClassGroupsOf(literals: LiteralSkeleton): LiteralGroup[] {
  const lines = literals.skeleton.split('\n');
  const lineOffsets = lineOffsetsOf(lines);
  const groups: LiteralGroup[] = [];

  for (const [headerIndex, line] of lines.entries()) {
    const header = line.match(CHOICES_CLASS);
    if (!header || !CHOICES_BASE.test(header[2])) continue;

    const bodyEndIndex = indentedBlockEndIndex(lines, headerIndex, header[1].length);
    const values = choicesMemberValues(literals, { lines, lineOffsets, headerIndex, bodyEndIndex });
    groups.push({ start: lineOffsets[headerIndex], end: lineOffsets[bodyEndIndex] + lines[bodyEndIndex].length, values });
  }
  return groups;
}

function sqlGroupsOf(sql: string, offset: number): LiteralGroup[] {
  return [...sql.matchAll(SQL_VALUE_LIST)].map(match => ({
    start: offset + (match.index ?? 0),
    end: offset + (match.index ?? 0) + match[0].length,
    values: [...match[0].matchAll(SQL_VALUE)].map(value => value[1]),
  }));
}

function groupsOf(content: string, marker: CommentMarker, filePath: string): LiteralGroup[] {
  if (marker === '--') return sqlGroupsOf(content, 0);

  const literals = skeletonOf(content, marker);
  const sqlInStrings = isTestFile(filePath) ? [] : stringLiteralRangesOf(content, marker)
    .flatMap(({ start, end }) => sqlGroupsOf(content.slice(start, end), start));
  const choicesClasses = marker === '#' ? choicesClassGroupsOf(literals) : [];
  return [...inlineGroupsOf(literals, marker), ...choicesClasses, ...sqlInStrings];
}

/** Skips groups whose lines all appear in `existingLines`; SQL inside strings is read outside test files only. */
function findTextBooleans(content: string, marker: CommentMarker, filePath: string, { existingLines = new Set<string>() } = {}): CodeHit[] {
  const hits = groupsOf(content, marker, filePath)
    .filter(group => isYesNoPair(group.values))
    .map(({ start, end }) => ({ startLine: lineNumberAt(content, start), endLine: lineNumberAt(content, end) }))
    .filter(({ startLine, endLine }) => !isPreexisting(content, startLine, endLine, existingLines))
    .map(({ startLine }) => ({ line: startLine, text: content.split('\n')[startLine - 1].trim() }));
  return uniqueByLine(hits);
}

export { findTextBooleans };
