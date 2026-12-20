import path from 'path';
import { stripNonCode } from './source-text.ts';
import { closingIndexOf, hitAt, isPreexisting, uniqueByLine } from './code-spans.ts';
import type { CodeHit } from './code-spans.ts';

type NamedFunction = { name: string, bodyStart: number, bodyEnd: number };

const SCRIPT_EXTENSIONS = new Set(['.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs', '.mts', '.cts']);
const HOOK_NAME = /^use[A-Z0-9]/;
const EFFECT_CALL = /(?<![\w$.])(?:React\.)?use(?:Layout)?Effect\s*\(/g;

const FUNCTION_HEAD = /\bfunction\s*\*?\s*([A-Za-z_$][\w$]*)\s*(?:<[^>(]*>)?\s*\(/g;
const WRAPPER_CALLS = String.raw`(?:(?:React\.)?(?:memo|forwardRef)\s*(?:<[^>(]*>)?\s*\(\s*){0,2}`;
const FUNCTION_VALUE = String.raw`(?:async\s+)?(?:function\b[^(]*\(|(?:<[^>(]*>\s*)?\(|[A-Za-z_$][\w$]*\s*=>)`;
const CONST_HEAD = new RegExp(String.raw`\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=;\n]+)?=\s*${WRAPPER_CALLS}${FUNCTION_VALUE}`, 'g');
const BODY_AFTER_ARROW = /^\s*(?::[^{};=]*)?=>\s*\{/;
const BODY_AFTER_PARAMS = /^\s*(?::[^{};=]*)?\{/;

const REQUEST_CALL = new RegExp([
  String.raw`(?<![\w$.])fetch\s*\(`,
  String.raw`\baxios\b`,
  String.raw`(?<![\w$])\$fetch\s*\(`,
  String.raw`(?<![\w$.])ky(?:\.\w+)?\s*\(`,
  String.raw`\bnew\s+XMLHttpRequest\b`,
  String.raw`\b(?:api|client|http|httpClient|axios|octokit|ky)\s*\.\s*request\s*\(`,
  String.raw`\b(?:api|client|http|httpClient)\s*\.\s*(?:get|post|put|patch|delete)\s*\(`,
].join('|'), 'g');

function checksEffects(filePath: string): boolean {
  return SCRIPT_EXTENSIONS.has(path.extname(filePath).toLowerCase());
}

function bodyOf(code: string, head: RegExpMatchArray): NamedFunction | null {
  const headEnd = (head.index ?? 0) + head[0].length;
  const isArrowWithParams = head[0].endsWith('(') && !/\bfunction\b/.test(head[0]);
  const paramsEnd = head[0].endsWith('(') ? closingIndexOf(code, headEnd - 1) + 1 : headEnd;
  if (paramsEnd === 0) return null;

  const bodyOpener = code.slice(paramsEnd).match(isArrowWithParams ? BODY_AFTER_ARROW : BODY_AFTER_PARAMS);
  if (!bodyOpener) return null;

  const bodyStart = paramsEnd + bodyOpener[0].length - 1;
  const bodyEnd = closingIndexOf(code, bodyStart);
  return { name: head[1], bodyStart, bodyEnd: bodyEnd < 0 ? code.length : bodyEnd };
}

function namedFunctionsOf(code: string): NamedFunction[] {
  const heads = [...code.matchAll(FUNCTION_HEAD), ...code.matchAll(CONST_HEAD)];
  return heads.map(head => bodyOf(code, head)).filter(namedFunction => namedFunction !== null);
}

function enclosingFunctionName(functions: NamedFunction[], offset: number): string | null {
  const enclosing = functions.filter(({ bodyStart, bodyEnd }) => bodyStart < offset && offset < bodyEnd);
  const innermost = enclosing.sort((first, second) => second.bodyStart - first.bodyStart)[0];
  return innermost ? innermost.name : null;
}

function effectCallHits(content: string, code: string, effectCall: RegExpMatchArray, { functions, isTest }: { functions: NamedFunction[], isTest: boolean }): CodeHit[] {
  const callStart = effectCall.index ?? 0;
  const openIndex = callStart + effectCall[0].length - 1;
  const closeIndex = closingIndexOf(code, openIndex);
  const effectName = effectCall[0].replace(/\s*\($/, '');
  const ownerName = enclosingFunctionName(functions, callStart);
  const hits: CodeHit[] = [];

  if (ownerName && !isTest && !HOOK_NAME.test(ownerName)) hits.push(hitAt(content, callStart, `${effectName} in ${ownerName}, which is not a hook`));

  const callArguments = code.slice(openIndex, closeIndex < 0 ? code.length : closeIndex);
  for (const request of callArguments.matchAll(REQUEST_CALL)) {
    hits.push(hitAt(content, openIndex + (request.index ?? 0), `request inside ${effectName}`));
  }
  return hits;
}

/** Skips an effect whose enclosing named function is not in the text, hits on lines in `existingLines`, and, in a test file, the not-in-a-hook hit. */
function findEffectMisuse(content: string, { existingLines = new Set<string>(), isTest = false } = {}): CodeHit[] {
  const code = stripNonCode(content, '//');
  const functions = namedFunctionsOf(code);
  const hits = [...code.matchAll(EFFECT_CALL)].flatMap(effectCall => effectCallHits(content, code, effectCall, { functions, isTest }));
  return uniqueByLine(hits.filter(hit => !isPreexisting(content, hit.line, hit.line, existingLines)));
}

export { checksEffects, findEffectMisuse };
