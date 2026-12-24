import path from 'path';

const SKIP_EXTENSIONS = new Set([
  '.md', '.mdx', '.json', '.jsonc', '.txt', '.yaml', '.yml', '.toml', '.lock',
  '.csv', '.env', '.html', '.htm', '.xml', '.svg', '.ini', '.cfg', '.conf',
  '.css', '.scss', '.less', '.snap', '.log', '.plist', '.properties',
]);
const SKIP_PATH = /(^|\/)(node_modules|dist|build|out|vendor|vendored|third_party|migrations|generated|__snapshots__|coverage|\.next|\.nuxt|target)\/|\.min\.|\.d\.ts$|\.generated\./i;

const MARKER_BY_EXTENSION = {
  '//': ['.js', '.jsx', '.mjs', '.cjs', '.ts', '.tsx', '.mts', '.cts', '.go', '.rs', '.java', '.kt', '.kts',
    '.swift', '.c', '.h', '.cpp', '.hpp', '.cc', '.cxx', '.cs', '.dart', '.php', '.scala', '.groovy',
    '.vue', '.svelte', '.astro', '.zig', '.m', '.mm'],
  '#': ['.py', '.pyi', '.rb', '.sh', '.zsh', '.bash', '.fish', '.pl', '.pm', '.r', '.ex', '.exs', '.nix',
    '.ipynb', '.tf', '.hcl', '.dockerfile'],
  '--': ['.sql', '.lua', '.hs', '.elm'],
};

type CommentMarker = keyof typeof MARKER_BY_EXTENSION;
type ParsedMarker = '//' | '#';
type TextSpan = { start: number, end: number };
type DocstringStyle = 'jsdoc' | 'python';

const PYTHON_EXTENSIONS = new Set(['.py', '.pyi']);

const TEST_FILE = /\.(spec|test|e2e-spec)\.[cm]?[jt]sx?$|(^|\/)(__tests__|e2e|tests?)\/|(^|\/)test_[^/]*\.py$|_test\.py$|(^|\/)conftest\.py$/;

/** Windows paths arrive with backslashes; the path patterns are written with forward slashes. */
function forwardSlashed(filePath: string): string {
  return filePath.replace(/\\/g, '/');
}

function commentMarkerFor(filePath: string): CommentMarker | null {
  const extension = path.extname(filePath).toLowerCase();
  if (SKIP_EXTENSIONS.has(extension)) return null;
  if (SKIP_PATH.test(forwardSlashed(filePath))) return null;

  for (const [marker, extensions] of Object.entries(MARKER_BY_EXTENSION)) {
    // Object.entries types its keys as string; these keys are the CommentMarker keys of MARKER_BY_EXTENSION.
    if (extensions.includes(extension)) return marker as CommentMarker;
  }
  return null;
}

function isPythonFile(filePath: string): boolean {
  return PYTHON_EXTENSIONS.has(path.extname(filePath).toLowerCase());
}

/** Only Python and the `//` languages have docstrings; other `#` languages use a comment for the same job. */
function docstringStyleFor(filePath: string): DocstringStyle | null {
  const marker = commentMarkerFor(filePath);
  if (!marker) return null;
  if (isPythonFile(filePath)) return 'python';
  return marker === '//' ? 'jsdoc' : null;
}

function isTestFile(filePath: string): boolean {
  return TEST_FILE.test(forwardSlashed(filePath));
}

function blankOut(text: string): string {
  return text.replace(/[^\n]/g, ' ');
}

/** A regex literal starts where an operand may, such as after `=`, `(` or `return`; a slash after a value is division. */
const SLASH_NON_CODE = /\/\*[\s\S]*?\*\/|\/\/[^\n]*|'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`|(?<=(?:^|[(,=:[!&|?{};]|\breturn)\s*)\/(?![/*>])(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\\n[])+\/(?!\/)[a-z]*/gm;
// A quote after a letter opens no string in Haskell, where a name may end in one; the capitals are SQL string prefixes.
const DASH_NON_CODE = /(?:(?<!\w)|(?<=\b[BENX]))'(?:''|\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|--[^\n]*/g;
const HASH_NON_CODE = /"""[\s\S]*?"""|'''[\s\S]*?'''|#[^\n]*|'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"/g;

const JSX_TEXT_STOPS_BEFORE_TRAILING_COMMENT = String.raw`(?!\s\/[/*])`;
const JSX_TEXT_CHARACTER_KEEPING_BACKTICKS_FOR_TEMPLATES = String.raw`[^<>{}\`\n]`;
/**
 * JSX text on one line, such as `Don't panic` in `<p>Don't panic</p>`, so its quotes are not read as strings; a tag
 * after a name or `>` is a generic such as `Promise<T>`, and JSX_EXPRESSIONS_MAX caps the scan back to the line start.
 */
const JSX_TEXT_RUN = `(?:${JSX_TEXT_STOPS_BEFORE_TRAILING_COMMENT}${JSX_TEXT_CHARACTER_KEEPING_BACKTICKS_FOR_TEMPLATES})+`;
const JSX_EXPRESSIONS_MAX = 8;
const JSX_SPAN_MAX_CHARACTERS = 200;
const JSX_TEXT_THEN_EXPRESSIONS = String.raw`(?:[^<>{}\n]{0,${JSX_SPAN_MAX_CHARACTERS}}\{[^{}\n]{0,${JSX_SPAN_MAX_CHARACTERS}}\}){0,${JSX_EXPRESSIONS_MAX}}`;
const JSX_EXPRESSIONS_THEN_TEXT = String.raw`(?:\{[^{}\n]{0,${JSX_SPAN_MAX_CHARACTERS}}\}[^<>{}\n]{0,${JSX_SPAN_MAX_CHARACTERS}}){0,${JSX_EXPRESSIONS_MAX}}`;

const JSX_ATTRIBUTES_MAX_CHARACTERS = 400;
const JSX_OPENING_TAG = String.raw`<(?<tag>[A-Za-z][\w.:-]*)(?:=>|[^<>\n]){0,${JSX_ATTRIBUTES_MAX_CHARACTERS}}>`;
const JSX_TAG_END = String.raw`(?:(?<![\w$)\]]\s*)(?:<[A-Za-z][\w.:-]*(?:=>|[^<>\n]){0,${JSX_ATTRIBUTES_MAX_CHARACTERS}}|<)|<\/[A-Za-z][\w.:-]*\s*)>`;
const JSX_TEXT_IN_TAG_PAIR = String.raw`(?<=${JSX_OPENING_TAG}${JSX_TEXT_THEN_EXPRESSIONS})${JSX_TEXT_RUN}(?=${JSX_EXPRESSIONS_THEN_TEXT}<\/\k<tag>\s*>)`;
const JSX_TEXT_AFTER_TAG = String.raw`(?<=${JSX_TAG_END}${JSX_TEXT_THEN_EXPRESSIONS})${JSX_TEXT_RUN}(?=<\/?[A-Za-z>]|\{)`;

const LITERAL_OR_COMMENT_BY_MARKER: Record<CommentMarker, RegExp> = {
  '//': new RegExp(`${JSX_TEXT_IN_TAG_PAIR}|${JSX_TEXT_AFTER_TAG}|${SLASH_NON_CODE.source}`, 'gm'),
  '#': HASH_NON_CODE,
  '--': DASH_NON_CODE,
};
/** Text after a lone tag can be code, such as `(res: Array` after `<T,>`, so the code checks blank only text inside a tag pair. */
const NON_CODE_BY_MARKER: Partial<Record<CommentMarker, RegExp>> = {
  '//': new RegExp(`${JSX_TEXT_IN_TAG_PAIR}|${SLASH_NON_CODE.source}`, 'gm'),
  '#': HASH_NON_CODE,
};
const TRIPLE_QUOTED = /^[rRuUbB]?("""|''')/;

const IMPORTS_BY_MARKER: Partial<Record<CommentMarker, RegExp>> = {
  '//': /^[ \t]*import\b(?:[^;{}\n]*\{[^}]*\})?[^;\n]*;?/gm,
  '#': /^[ \t]*(?:from\s+\S+\s+)?import\b(?:[^\n(]*\([^)]*\))?[^\n]*/gm,
};

const COMMENT_OPENER_BY_MARKER: Record<CommentMarker, RegExp> = { '//': /^\/[/*]/, '#': /^#/, '--': /^--/ };

/** Start and end offsets of each comment; a comment marker inside a string is not a comment. */
function commentRangesOf(content: string, marker: CommentMarker): TextSpan[] {
  const commentOpener = COMMENT_OPENER_BY_MARKER[marker];

  return [...content.matchAll(LITERAL_OR_COMMENT_BY_MARKER[marker])]
    .filter(([text]) => commentOpener.test(text))
    .map(match => ({ start: match.index, end: match.index + match[0].length }));
}

/** Start and end offsets of each string literal, triple-quoted and template strings included; JSX text and regex literals are not strings. */
function stringLiteralRangesOf(content: string, marker: CommentMarker): TextSpan[] {
  return [...content.matchAll(LITERAL_OR_COMMENT_BY_MARKER[marker])]
    .filter(([text]) => /^['"`]/.test(text))
    .map(match => ({ start: match.index, end: match.index + match[0].length }));
}

const MULTILINE_STRING_OR_NON_CODE: Record<ParsedMarker, RegExp> = {
  '//': new RegExp(`${JSX_TEXT_IN_TAG_PAIR}|${JSX_TEXT_AFTER_TAG}|${SLASH_NON_CODE.source}|\`[\\s\\S]*`, 'gm'),
  '#': new RegExp(String.raw`"""[\s\S]*?"""|'''[\s\S]*?'''|(?:"""|''')[\s\S]*|${HASH_NON_CODE.source}`, 'g'),
};
const MULTILINE_STRING = /^['"`][^\n]*\n/;

/** Start and end offsets of each string that spans lines, one left open by an edit included. */
function multilineStringRangesOf(content: string, marker: ParsedMarker): TextSpan[] {
  return [...content.matchAll(MULTILINE_STRING_OR_NON_CODE[marker])]
    .filter(([text]) => MULTILINE_STRING.test(text))
    .map(match => ({ start: match.index, end: match.index + match[0].length }));
}

/** Start and end offsets of each triple-quoted string, which includes every docstring; a triple quote inside a comment or another string is not one. */
function tripleQuotedRangesOf(content: string): TextSpan[] {
  return [...content.matchAll(HASH_NON_CODE)]
    .filter(([text]) => TRIPLE_QUOTED.test(text))
    .map(match => ({ start: match.index, end: match.index + match[0].length }));
}

const PYTHON_STRING_PREFIX = /^\s*[rRuU]?$/;

function startsItsLine(content: string, offset: number): boolean {
  const lineStart = content.lastIndexOf('\n', offset - 1) + 1;
  return PYTHON_STRING_PREFIX.test(content.slice(lineStart, offset));
}

function normalizeCommentText(text: string): string {
  return text.replace(/^[\s*\/!#\-=~>|:]+/, '').trim().toLowerCase();
}

/** The index of the last line of the block indented deeper than `headerIndent` that starts after `headerIndex`. */
function indentedBlockEndIndex(codeLines: string[], headerIndex: number, headerIndent: number): number {
  let lastBodyIndex = headerIndex;

  for (let index = headerIndex + 1; index < codeLines.length; index++) {
    if (codeLines[index].trim() === '') continue;
    if (codeLines[index].search(/\S/) <= headerIndent) break;
    lastBodyIndex = index;
  }
  return lastBodyIndex;
}

/**
 * Keeps line and column positions, and keeps triple-quoted strings, because the comment checks judge docstrings.
 */
function blankStringLiterals(content: string, marker: CommentMarker): string {
  const commentOpener = COMMENT_OPENER_BY_MARKER[marker];

  return content.replace(LITERAL_OR_COMMENT_BY_MARKER[marker], text => commentOpener.test(text) || TRIPLE_QUOTED.test(text) ? text : blankOut(text));
}

/** Replaces comments, strings, JSX text, and import statements with spaces; line and column positions are preserved. */
function stripNonCode(content: string, marker: CommentMarker): string {
  const nonCode = NON_CODE_BY_MARKER[marker];
  const imports = IMPORTS_BY_MARKER[marker];
  if (!nonCode || !imports) return content;

  return content.replace(nonCode, blankOut).replace(imports, blankOut);
}

function lineNumberAt(content: string, offset: number): number {
  return content.slice(0, offset).split('\n').length;
}

export type { CommentMarker, DocstringStyle, ParsedMarker, TextSpan };

export {
  commentMarkerFor,
  docstringStyleFor,
  isPythonFile,
  isTestFile,
  lineNumberAt,
  multilineStringRangesOf,
  normalizeCommentText,
  startsItsLine,
  tripleQuotedRangesOf,
  stringLiteralRangesOf,
  stripNonCode,
  blankStringLiterals,
  commentRangesOf,
  indentedBlockEndIndex,
};
