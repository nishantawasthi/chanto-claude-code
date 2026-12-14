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

function isTestFile(filePath: string): boolean {
  return TEST_FILE.test(forwardSlashed(filePath));
}

function blankOut(text: string): string {
  return text.replace(/[^\n]/g, ' ');
}

/** A regex literal starts where an operand may, such as after `=`, `(` or `return`; a slash after a value is division. */
const SLASH_NON_CODE = /\/\*[\s\S]*?\*\/|\/\/[^\n]*|'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`|(?<=(?:^|[(,=:[!&|?{};]|\breturn)\s*)\/(?![/*>])(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\\n[])+\/(?!\/)[a-z]*/gm;
const HASH_NON_CODE = /"""[\s\S]*?"""|'''[\s\S]*?'''|#[^\n]*|'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"/g;

/**
 * Text between JSX tags on one line, such as `Don't panic` in `<p>Don't panic</p>` or ` don't` in
 * `<p>{name} don't</p>`, so its quotes and slashes are not read as strings or comments. Text inside a pair of matching
 * tags always counts. Otherwise an opening tag never follows a name or a closing bracket, where a generic such as
 * `Promise<T>` does, and the text ends at a tag or a `{`. Between the tag and the text there may be up to
 * JSX_EXPRESSIONS_MAX `{expression}` groups without nested braces, each with text before it; the caps keep a long line
 * of code from making every position scan back to the line start. The text stops before a ` //` comment, and a
 * backtick stays, so template literals still pair.
 */
const JSX_TEXT_RUN = String.raw`(?:(?!\s\/[/*])[^<>{}\`\n])+`;
const JSX_EXPRESSIONS_MAX = 8;
const JSX_SPAN_MAX_CHARACTERS = 200;
const JSX_TEXT_THEN_EXPRESSIONS = String.raw`(?:[^<>{}\n]{0,${JSX_SPAN_MAX_CHARACTERS}}\{[^{}\n]{0,${JSX_SPAN_MAX_CHARACTERS}}\}){0,${JSX_EXPRESSIONS_MAX}}`;
const JSX_EXPRESSIONS_THEN_TEXT = String.raw`(?:\{[^{}\n]{0,${JSX_SPAN_MAX_CHARACTERS}}\}[^<>{}\n]{0,${JSX_SPAN_MAX_CHARACTERS}}){0,${JSX_EXPRESSIONS_MAX}}`;
const JSX_ATTRIBUTES_MAX_CHARACTERS = 400;
const JSX_OPENING_TAG = String.raw`<(?<tag>[A-Za-z][\w.:-]*)(?:=>|[^<>\n]){0,${JSX_ATTRIBUTES_MAX_CHARACTERS}}>`;
const JSX_TAG_END = String.raw`(?:(?<![\w$)\]]\s*)(?:<[A-Za-z][\w.:-]*(?:=>|[^<>\n]){0,${JSX_ATTRIBUTES_MAX_CHARACTERS}}|<)|<\/[A-Za-z][\w.:-]*\s*)>`;
const JSX_TEXT_IN_TAG_PAIR = String.raw`(?<=${JSX_OPENING_TAG}${JSX_TEXT_THEN_EXPRESSIONS})${JSX_TEXT_RUN}(?=${JSX_EXPRESSIONS_THEN_TEXT}<\/\k<tag>\s*>)`;
const JSX_TEXT_AFTER_TAG = String.raw`(?<=${JSX_TAG_END}${JSX_TEXT_THEN_EXPRESSIONS})${JSX_TEXT_RUN}(?=<\/?[A-Za-z>]|\{)`;
const LITERAL_OR_COMMENT_BY_MARKER: Partial<Record<CommentMarker, RegExp>> = {
  '//': new RegExp(`${JSX_TEXT_IN_TAG_PAIR}|${JSX_TEXT_AFTER_TAG}|${SLASH_NON_CODE.source}`, 'gm'),
  '#': HASH_NON_CODE,
};
/** Text after a lone tag can be code, such as `(res: Array` after `<T,>`, so the code checks blank only text inside a tag pair. */
const NON_CODE_BY_MARKER: Partial<Record<CommentMarker, RegExp>> = {
  '//': new RegExp(`${JSX_TEXT_IN_TAG_PAIR}|${SLASH_NON_CODE.source}`, 'gm'),
  '#': HASH_NON_CODE,
};
const IMPORTS_BY_MARKER: Partial<Record<CommentMarker, RegExp>> = {
  '//': /^[ \t]*import\b(?:[^;{}\n]*\{[^}]*\})?[^;\n]*;?/gm,
  '#': /^[ \t]*(?:from\s+\S+\s+)?import\b(?:[^\n(]*\([^)]*\))?[^\n]*/gm,
};

const COMMENT_OPENER_BY_MARKER: Partial<Record<CommentMarker, RegExp>> = { '//': /^\/[/*]/, '#': /^#/ };

/** Start and end offsets of each comment; a comment marker inside a string is not a comment. */
function commentRangesOf(content: string, marker: CommentMarker): TextSpan[] {
  const nonCode = LITERAL_OR_COMMENT_BY_MARKER[marker];
  const commentOpener = COMMENT_OPENER_BY_MARKER[marker];
  if (!nonCode || !commentOpener) return [];

  return [...content.matchAll(nonCode)]
    .filter(([text]) => commentOpener.test(text))
    .map(match => ({ start: match.index, end: match.index + match[0].length }));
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

const TRIPLE_QUOTED = /^[rRuUbB]?("""|''')/;

/**
 * Replaces one-line strings, template literals, regex literals and JSX text with spaces, so a comment marker inside
 * one is not read as a comment. Triple-quoted strings stay, because the comment checks judge docstrings. Line and
 * column positions are preserved.
 */
function blankStringLiterals(content: string, marker: CommentMarker): string {
  const nonCode = LITERAL_OR_COMMENT_BY_MARKER[marker];
  const commentOpener = COMMENT_OPENER_BY_MARKER[marker];
  if (!nonCode || !commentOpener) return content;

  return content.replace(nonCode, text => commentOpener.test(text) || TRIPLE_QUOTED.test(text) ? text : blankOut(text));
}

/** Replaces comments, strings, JSX text, and import statements with spaces; line and column positions are preserved. */
function stripNonCode(content: string, marker: CommentMarker): string {
  const nonCode = NON_CODE_BY_MARKER[marker];
  const imports = IMPORTS_BY_MARKER[marker];
  if (!nonCode || !imports) return content;

  return content.replace(nonCode, blankOut).replace(imports, blankOut);
}

export type { CommentMarker, ParsedMarker, TextSpan };

export {
  commentMarkerFor,
  isTestFile,
  stripNonCode,
  blankStringLiterals,
  commentRangesOf,
  indentedBlockEndIndex,
};
