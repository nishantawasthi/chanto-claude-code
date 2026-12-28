import path from 'path';
import { indentedBlockEndIndex, stripNonCode } from './source-text.ts';
import { closingIndexOf, headerColonIndex, hitAt } from './code-spans.ts';
import type { CommentMarker, TextSpan } from './source-text.ts';
import type { CodeHit } from './code-spans.ts';

type Branch = { start: number, condition: TextSpan, next: number };
type BranchReader = (code: string, start: number) => Branch | null;
type Source = { content: string, code: string };
type CaseChain = { start: number, conditions: string[], reason: string };

const MIN_CASES = 3;
const CHECKED_EXTENSIONS = new Set(['.js', '.jsx', '.mjs', '.cjs', '.ts', '.tsx', '.mts', '.cts', '.vue', '.svelte', '.astro', '.py', '.pyi']);

const SCRIPT_IF = /\bif\s*(?=\()/g;
const SCRIPT_ELSE_IF = /^\s*else\s+(?=if\b)/;
const PYTHON_IF = /^[ \t]*(?:el)?if\b/gm;
const PYTHON_ELIF = /^\s*elif\b/;

/** Strings are blanked before these run, so an empty side of a comparison is a string. */
const SCRIPT_CONSTANT = /^(?:|-?\d[\w.]*|true|false|null|undefined|[A-Z][A-Z\d_]*|(?:\w+\.)*[A-Z]\w*(?:\.\w+)+)$/;
/** Leaves out a bare name such as OPEN, because `case OPEN:` in a `match` binds it and compares nothing. */
const PYTHON_CONSTANT = /^(?:|-?\d[\w.]*|True|False|None|(?:\w+\.)*[A-Z]\w*(?:\.\w+)+)$/;

const SCRIPT_EQUALITY = /^([^=<>!&|?]*)===([^=<>!&|?]*)$/;
const PYTHON_EQUALITY = /^([^=<>!]*?)(?:==|\bis\b(?!\s+not\b))([^=<>!]*)$/;
const PYTHON_MEMBERSHIP = /^([^=<>!]*?)\bin\s*[([{]([^()[\]{}]*)[)\]}]\s*$/;
const EITHER_OR = /\|\||\bor\b/g;
const PYTHON_JOINED_TESTS = /\b(?:and|not)\b/;

function checksCaseChains(filePath: string): boolean {
  return CHECKED_EXTENSIONS.has(path.extname(filePath).toLowerCase());
}

function statementEndIndex(code: string, bodyStart: number): number {
  const firstIndex = bodyStart + code.slice(bodyStart).search(/\S|$/);
  if (code[firstIndex] === '{') return closingIndexOf(code, firstIndex);

  const lengthToEnd = code.slice(firstIndex).search(/;|\n(?=\s*else\b)/);
  return lengthToEnd < 0 ? -1 : firstIndex + lengthToEnd;
}

const readScriptBranch: BranchReader = (code, start) => {
  const openIndex = code.indexOf('(', start);
  const closeIndex = closingIndexOf(code, openIndex);
  if (closeIndex < 0) return null;

  const bodyEnd = statementEndIndex(code, closeIndex + 1);
  const elseIf = bodyEnd < 0 ? null : SCRIPT_ELSE_IF.exec(code.slice(bodyEnd + 1));
  const next = elseIf ? bodyEnd + 1 + elseIf[0].length : -1;

  return { start, condition: { start: openIndex + 1, end: closeIndex }, next };
};

const readPythonBranch: BranchReader = (code, start) => {
  const keywordEnd = start + code.slice(start).search(/if\b/) + 'if'.length;
  const colonIndex = headerColonIndex(code, keywordEnd);
  if (colonIndex < 0) return null;

  const codeLines = code.split('\n');
  const headerIndent = code.slice(start).search(/\S/);
  const headerEndLine = code.slice(0, colonIndex).split('\n').length - 1;
  const bodyEndLine = indentedBlockEndIndex(codeLines, headerEndLine, headerIndent);
  const nextLine = codeLines.findIndex((line, index) => index > bodyEndLine && line.trim() !== '');
  const isElif = nextLine >= 0 && PYTHON_ELIF.test(codeLines[nextLine]) && codeLines[nextLine].search(/\S/) === headerIndent;
  const next = isElif ? codeLines.slice(0, nextLine).join('\n').length + 1 : -1;

  return { start, condition: { start: keywordEnd, end: colonIndex }, next };
};

/** Each chain in reading order; a branch belongs to one chain only. */
function branchChains(code: string, ifPattern: RegExp, readBranch: BranchReader): Branch[][] {
  const seenStarts = new Set<number>();
  const chains: Branch[][] = [];

  for (const { index } of code.matchAll(ifPattern)) {
    const chain: Branch[] = [];
    let start = seenStarts.has(index) ? -1 : index;

    while (start >= 0) {
      seenStarts.add(start);
      const branch = readBranch(code, start);
      if (branch) chain.push(branch);
      start = branch?.next ?? -1;
    }
    if (chain.length >= MIN_CASES) chains.push(chain);
  }
  return chains;
}

function alternativesOf(code: string, { start, end }: TextSpan): TextSpan[] {
  const alternatives: TextSpan[] = [];
  let alternativeStart = start;

  for (const separator of code.slice(start, end).matchAll(EITHER_OR)) {
    alternatives.push({ start: alternativeStart, end: start + separator.index });
    alternativeStart = start + separator.index + separator[0].length;
  }
  return [...alternatives, { start: alternativeStart, end }];
}

function comparedSideOf(source: Source, sides: TextSpan[], constant: RegExp): string | null {
  const variableSides = sides.filter(({ start, end }) => !constant.test(source.code.slice(start, end).trim()));
  const [variableSide] = variableSides;
  if (variableSides.length !== 1) return null;

  return source.content.slice(variableSide.start, variableSide.end).replace(/\s+/g, '');
}

function scriptValueOf(source: Source, { start, end }: TextSpan): string | null {
  const equality = SCRIPT_EQUALITY.exec(source.code.slice(start, end));
  if (!equality) return null;

  const [, left, right] = equality;
  return comparedSideOf(source, [{ start, end: start + left.length }, { start: end - right.length, end }], SCRIPT_CONSTANT);
}

function pythonValueOf(source: Source, { start, end }: TextSpan): string | null {
  const comparison = source.code.slice(start, end);
  if (PYTHON_JOINED_TESTS.test(comparison)) return null;

  const membership = PYTHON_MEMBERSHIP.exec(comparison);
  if (membership) {
    const [, member, choices] = membership;
    const areChoicesConstant = choices.split(',').every(choice => PYTHON_CONSTANT.test(choice.trim()));
    return areChoicesConstant ? comparedSideOf(source, [{ start, end: start + member.length }], PYTHON_CONSTANT) : null;
  }

  const equality = PYTHON_EQUALITY.exec(comparison);
  if (!equality) return null;

  const [, left, right] = equality;
  return comparedSideOf(source, [{ start, end: start + left.length }, { start: end - right.length, end }], PYTHON_CONSTANT);
}

/** The one value a whole chain compares with constants; null when any branch tests something else. */
function comparedValueOf(source: Source, chain: Branch[], valueOf: typeof scriptValueOf): string | null {
  const alternatives = chain.flatMap(({ condition }) => alternativesOf(source.code, condition));
  const comparedValues = new Set(alternatives.map(alternative => valueOf(source, alternative)));
  const [comparedValue] = comparedValues;

  return comparedValues.size === 1 ? comparedValue : null;
}

/** Holds only chains where every branch compares the same value, because only then does one `switch` or `match` replace them. */
function caseChainsOf(content: string, marker: CommentMarker): CaseChain[] {
  const source = { content, code: stripNonCode(content, marker) };
  const isPython = marker === '#';
  const chains = isPython ? branchChains(source.code, PYTHON_IF, readPythonBranch) : branchChains(source.code, SCRIPT_IF, readScriptBranch);

  return chains.flatMap(chain => {
    const comparedValue = comparedValueOf(source, chain, isPython ? pythonValueOf : scriptValueOf);
    if (!comparedValue) return [];

    const conditions = chain.map(({ condition }) => content.slice(condition.start, condition.end).replace(/\s+/g, ''));
    return [{ start: chain[0].condition.start, conditions, reason: `${chain.length} branches on ${comparedValue}` }];
  });
}

/** Skips each chain that shares a condition with one in `existingContent`, so an old chain may still be edited. */
function findCaseChains(content: string, marker: CommentMarker, { existingContent = '' } = {}): CodeHit[] {
  const oldChains = caseChainsOf(existingContent, marker);

  const newChains = caseChainsOf(content, marker).filter(({ conditions }) => {
    const oldIndex = oldChains.findIndex(oldChain => oldChain.conditions.some(condition => conditions.includes(condition)));
    if (oldIndex >= 0) oldChains.splice(oldIndex, 1);
    return oldIndex < 0;
  });

  return newChains.map(({ start, reason }) => hitAt(content, start, reason));
}

export { checksCaseChains, findCaseChains };
