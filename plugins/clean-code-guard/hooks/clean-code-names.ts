import { stripNonCode } from './clean-code-shared.ts';
import type { CommentMarker } from './clean-code-shared.ts';

type DeclaredName = { name: string, position: string };
type Declaration = DeclaredName & { offset: number };
type BadName = DeclaredName & { line: number };

const SHAPE_NAMES = new Set(['data', 'temp', 'tmp', 'val', 'res', 'result', 'obj', 'arr', 'item', 'thing',
  'stuff', 'helper', 'foo', 'info']);
const BAD_SUFFIX = /[a-z0-9](Data|Info|Object|Wrapper|Manager|Helper|Utils)$|._(data|info|object|wrapper|manager|helper|utils)$/;
// "Master data" is a SmartRead product feature, not a shape suffix.
const DOMAIN_TERM_ENDING = /master_?data$/i;
const CONVERTER_NAME = /^(to|as|from)(Data|Info|Object)$/;
const TEST_CONVENTION_NAMES = new Set(['res', 'result']);
const EXPRESS_REQUEST_NAMES = new Set(['req', 'request']);
const PYTHON_RECEIVERS = new Set(['self', 'cls']);

const IDENTIFIER = /^[A-Za-z_$][\w$]*/;
const PARAMETER_MODIFIERS = /^(?:(?:public|private|protected|readonly|override)\s+)+/;
const NOT_METHOD_NAMES = new Set(['if', 'for', 'while', 'switch', 'catch', 'with', 'return', 'await', 'typeof',
  'new', 'super', 'function']);

const DECLARATION = /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)/g;
const OBJECT_DESTRUCTURING = /\b(?:const|let|var)\s*\{([^{}]*)\}/g;
const ARRAY_DESTRUCTURING = /\b(?:const|let|var)\s*\[([^[\]]*)\]/g;
const NAMED_DECLARATION = /\b(?:function\s*\*?|class)\s+([A-Za-z_$][\w$]*)/g;
const BARE_ARROW_PARAMETER = /(?<![\w$.])(?<!:\s*)([A-Za-z_$][\w$]*)\s*=>/g;
const FUNCTION_HEAD = /\bfunction\b\s*\*?\s*[\w$]*\s*(?:<[^>]*>)?\s*$/;
const METHOD_HEAD = /^\s*(?:(?:public|private|protected|static|async|readonly|override|abstract|get|set)\s+)*\*?\s*([A-Za-z_$][\w$]*)\s*(?:<[^>]*>)?\s*$/;
const ARROW_AFTER_PARAMETERS = /^\s*(?::\s*[^=;{}()]+?)?\s*=>/;
const BLOCK_AFTER_PARAMETERS = /^\s*(?::\s*[^=;{}()]+?)?\s*\{/;

const PYTHON_ASSIGNMENT = /^[ \t]*([A-Za-z_]\w*(?:[ \t]*,[ \t]*[A-Za-z_]\w*)*)[ \t]*(?::[ \t]*[^=\n]+)?[ \t]*=(?!=)/gm;
const PYTHON_LOOP_TARGET = /\bfor\s+([\w\s,()]+?)\s+in\b/g;
const PYTHON_AS_TARGET = /\bas\s+([A-Za-z_]\w*)/g;
const PYTHON_CLASS_DECLARATION = /\bclass\s+([A-Za-z_]\w*)[ \t]*(\(?)/g;
const PYTHON_DEF_OPEN = /\bdef\s+([A-Za-z_]\w*)\s*\(/g;
const PYTHON_LAMBDA = /\blambda\s+([^:]*):/g;

// Django and DRF own these signatures: an override that renames them breaks the base contract or the linter.
const FRAMEWORK_METHOD_NAMES = new Set(['get_context_data', 'get_object', 'get_changeform_initial_data', 'setUpTestData']);
const FRAMEWORK_METHOD_PARAMETERS = new Set(['validated_data', 'obj']);
const DATA_PARAMETER_METHODS = new Set(['to_internal_value', 'run_validation', 'get_paginated_response',
  'get_success_headers', 'value_from_datadict']);
const MANAGER_BASE_CLASS = /Manager\b/;

function isShapeName(name: string): boolean {
  if (SHAPE_NAMES.has(name)) return true;
  return BAD_SUFFIX.test(name) && !DOMAIN_TERM_ENDING.test(name) && !CONVERTER_NAME.test(name);
}

function lineStartsOf(text: string): number[] {
  const starts = [0];
  for (let offset = 0; offset < text.length; offset++) {
    if (text[offset] === '\n') starts.push(offset + 1);
  }
  return starts;
}

function lineNumberAt(lineStarts: number[], offset: number): number {
  let low = 0;
  let high = lineStarts.length - 1;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (lineStarts[middle] <= offset) low = middle;
    else high = middle - 1;
  }
  return low + 1;
}

function splitTopLevel(text: string): string[] {
  const pieces: string[] = [];
  let depth = 0;
  let pieceStart = 0;

  for (let offset = 0; offset < text.length; offset++) {
    const character = text[offset];
    const isArrow = character === '>' && text[offset - 1] === '=';
    if ('([{<'.includes(character)) depth++;
    if (')]}'.includes(character) || (character === '>' && !isArrow)) depth--;
    if (character === ',' && depth === 0) {
      pieces.push(text.slice(pieceStart, offset));
      pieceStart = offset + 1;
    }
  }

  pieces.push(text.slice(pieceStart));
  return pieces.map(piece => piece.trim()).filter(Boolean);
}

function matchingCloseOf(text: string, openOffset: number): number {
  const pairs: Record<string, string> = { '(': ')', '{': '}', '[': ']' };
  const opener = text[openOffset];
  let depth = 0;

  for (let offset = openOffset; offset < text.length; offset++) {
    if (text[offset] === opener) depth++;
    if (text[offset] === pairs[opener]) depth--;
    if (depth === 0) return offset;
  }
  return -1;
}

function namesInObjectPattern(inner: string): DeclaredName[] {
  const names: DeclaredName[] = [];
  for (const piece of splitTopLevel(inner)) {
    const rest = piece.match(/^\.\.\.([A-Za-z_$][\w$]*)/);
    const shorthand = piece.match(/^([A-Za-z_$][\w$]*)\s*(?:=.*)?$/s);
    const renamed = piece.match(/^(?:[A-Za-z_$][\w$]*|\[[^\]]*\])\s*:\s*([A-Za-z_$][\w$]*)/);
    const name = (rest || shorthand || renamed || [])[1];
    if (name) names.push({ name, position: renamed ? 'destructured' : 'destructured without rename' });
  }
  return names;
}

function namesInArrayPattern(inner: string): DeclaredName[] {
  return splitTopLevel(inner)
    .map(piece => piece.match(/^(?:\.\.\.)?([A-Za-z_$][\w$]*)/))
    .filter(match => match !== null)
    .map(match => ({ name: match[1], position: 'array destructuring' }));
}

function namesInParameterList(inner: string): DeclaredName[] {
  const names: DeclaredName[] = [];
  let previousName: string | null = null;

  for (const rawPiece of splitTopLevel(inner)) {
    const piece = rawPiece.replace(/^\.\.\./, '').replace(PARAMETER_MODIFIERS, '');

    if (piece.startsWith('{')) {
      const closeOffset = matchingCloseOf(piece, 0);
      names.push(...namesInObjectPattern(piece.slice(1, closeOffset < 0 ? undefined : closeOffset)));
      previousName = null;
      continue;
    }

    if (piece.startsWith('[')) {
      const closeOffset = matchingCloseOf(piece, 0);
      names.push(...namesInArrayPattern(piece.slice(1, closeOffset < 0 ? undefined : closeOffset)));
      previousName = null;
      continue;
    }

    const name = (piece.match(IDENTIFIER) || [])[0];
    const isExpressResponse = name === 'res' && EXPRESS_REQUEST_NAMES.has(previousName ?? '');
    if (name && name !== 'this' && !isExpressResponse) names.push({ name, position: 'parameter' });
    previousName = name ?? null;
  }
  return names;
}

function isParameterList(code: string, openOffset: number, closeOffset: number): boolean {
  const lineStart = code.lastIndexOf('\n', openOffset) + 1;
  const textBefore = code.slice(lineStart, openOffset);
  const textAfter = code.slice(closeOffset + 1, closeOffset + 200);

  if (FUNCTION_HEAD.test(textBefore)) return true;
  if (ARROW_AFTER_PARAMETERS.test(textAfter)) return true;

  const methodName = (textBefore.match(METHOD_HEAD) || [])[1];
  return Boolean(methodName) && !NOT_METHOD_NAMES.has(methodName) && BLOCK_AFTER_PARAMETERS.test(textAfter);
}

function* scriptDeclarations(code: string): Generator<Declaration> {
  for (const match of code.matchAll(DECLARATION)) {
    yield { offset: match.index, name: match[1], position: 'variable' };
  }

  for (const match of code.matchAll(OBJECT_DESTRUCTURING)) {
    for (const found of namesInObjectPattern(match[1])) yield { offset: match.index, ...found };
  }

  for (const match of code.matchAll(ARRAY_DESTRUCTURING)) {
    for (const found of namesInArrayPattern(match[1])) yield { offset: match.index, ...found };
  }

  for (const match of code.matchAll(NAMED_DECLARATION)) {
    yield { offset: match.index, name: match[1], position: match[0].startsWith('class') ? 'class' : 'function' };
  }

  for (const match of code.matchAll(BARE_ARROW_PARAMETER)) {
    yield { offset: match.index, name: match[1], position: 'parameter' };
  }

  for (let openOffset = code.indexOf('('); openOffset >= 0; openOffset = code.indexOf('(', openOffset + 1)) {
    const closeOffset = matchingCloseOf(code, openOffset);
    if (closeOffset < 0 || !isParameterList(code, openOffset, closeOffset)) continue;

    for (const found of namesInParameterList(code.slice(openOffset + 1, closeOffset))) {
      yield { offset: openOffset, ...found };
    }
  }
}

function bracketDepthByLine(code: string): number[] {
  const depths: number[] = [];
  let depth = 0;

  for (const line of code.split('\n')) {
    depths.push(depth);
    for (const character of line) {
      if ('([{'.includes(character)) depth++;
      if (')]}'.includes(character)) depth = Math.max(0, depth - 1);
    }
  }
  return depths;
}

function pythonParameterNames(parameterList: string): string[] {
  return splitTopLevel(parameterList)
    .map(piece => (piece.replace(/^\*{1,2}/, '').match(IDENTIFIER) || [])[0])
    .filter((name): name is string => Boolean(name));
}

function isFrameworkParameter(name: string, methodName: string | null): boolean {
  if (!methodName) return false;
  if (FRAMEWORK_METHOD_PARAMETERS.has(name)) return true;
  return name === 'data' && DATA_PARAMETER_METHODS.has(methodName);
}

function isManagerSubclass(code: string, classMatch: RegExpExecArray): boolean {
  const [declaration, className] = classMatch;
  if (!className.endsWith('Manager') || !declaration.endsWith('(')) return false;

  const openOffset = classMatch.index + declaration.length - 1;
  const closeOffset = matchingCloseOf(code, openOffset);
  return closeOffset >= 0 && MANAGER_BASE_CLASS.test(code.slice(openOffset + 1, closeOffset));
}

function* pythonDeclarations(code: string): Generator<Declaration> {
  const lineStarts = lineStartsOf(code);
  const depths = bracketDepthByLine(code);

  for (const match of code.matchAll(PYTHON_ASSIGNMENT)) {
    const isKeywordArgument = depths[lineNumberAt(lineStarts, match.index) - 1] > 0;
    if (isKeywordArgument) continue;
    for (const name of match[1].split(',')) yield { offset: match.index, name: name.trim(), position: 'variable' };
  }

  for (const match of code.matchAll(PYTHON_LOOP_TARGET)) {
    for (const name of match[1].split(/[\s,()]+/).filter(Boolean)) {
      yield { offset: match.index, name, position: 'loop variable' };
    }
  }

  for (const match of code.matchAll(PYTHON_AS_TARGET)) {
    yield { offset: match.index, name: match[1], position: 'variable' };
  }

  for (const match of code.matchAll(PYTHON_CLASS_DECLARATION)) {
    if (!isManagerSubclass(code, match)) yield { offset: match.index, name: match[1], position: 'class' };
  }

  for (const match of code.matchAll(PYTHON_DEF_OPEN)) {
    const functionName = match[1];
    const openOffset = match.index + match[0].length - 1;
    const closeOffset = matchingCloseOf(code, openOffset);
    const parameterNames = closeOffset < 0 ? [] : pythonParameterNames(code.slice(openOffset + 1, closeOffset));
    const methodName = PYTHON_RECEIVERS.has(parameterNames[0]) ? functionName : null;

    if (methodName === null || !FRAMEWORK_METHOD_NAMES.has(methodName)) yield { offset: match.index, name: functionName, position: 'function' };

    for (const name of parameterNames) {
      if (PYTHON_RECEIVERS.has(name) || isFrameworkParameter(name, methodName)) continue;
      yield { offset: openOffset, name, position: 'parameter' };
    }
  }

  for (const match of code.matchAll(PYTHON_LAMBDA)) {
    for (const piece of match[1].split(',')) {
      const name = (piece.trim().replace(/^\*{1,2}/, '').match(IDENTIFIER) || [])[0];
      if (name) yield { offset: match.index, name, position: 'parameter' };
    }
  }
}

/**
 * Finds declarations that use shape names or shape suffixes.
 * Names listed in `existingNames` are the file's own convention and never reported; in test files `res` and
 * `result` are allowed.
 */
function findBadNames(content: string, marker: CommentMarker, { isTest = false, existingNames = new Set<string>() } = {}): BadName[] {
  const code = stripNonCode(content, marker);
  const lineStarts = lineStartsOf(code);
  const declarations = marker === '#' ? pythonDeclarations(code) : scriptDeclarations(code);
  const reported = new Map<string, BadName>();

  for (const { offset, name, position } of declarations) {
    if (!isShapeName(name) || existingNames.has(name)) continue;
    if (isTest && TEST_CONVENTION_NAMES.has(name)) continue;

    const line = lineNumberAt(lineStarts, offset + code.slice(offset).search(/\S/));
    const key = `${line}:${name}`;
    if (!reported.has(key)) reported.set(key, { line, name, position });
  }

  return [...reported.values()].sort((first, second) => first.line - second.line);
}

export { findBadNames, isShapeName };
