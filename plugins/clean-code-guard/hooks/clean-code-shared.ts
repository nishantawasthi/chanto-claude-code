import fs from 'fs';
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

type HookPayload = {
  session_id?: string,
  agent_id?: string,
  agent_type?: string,
  hook_event_name?: string,
  command_name?: string,
  tool_name?: string,
  tool_input?: ToolInput & { skill?: string },
  source?: string,
  cwd?: string,
  stop_hook_active?: boolean,
  last_assistant_message?: string,
};

type TextEdit = { old_string?: string, new_string?: string };

type ToolInput = TextEdit & {
  file_path?: string,
  notebook_path?: string,
  path?: string,
  content?: string,
  edits?: TextEdit[],
  edit_mode?: string,
  mode?: string,
  new_source?: string,
  source?: string,
};

const PYTHON_EXTENSIONS = new Set(['.py', '.pyi']);
const NAME_CHECKED_EXTENSIONS = new Set(['.js', '.jsx', '.mjs', '.cjs', '.ts', '.tsx', '.mts', '.cts',
  '.vue', '.svelte', '.astro', '.py', '.pyi']);

const TEST_FILE = /\.(spec|test|e2e-spec)\.[cm]?[jt]sx?$|(^|\/)(__tests__|e2e|tests?)\/|(^|\/)test_[^/]*\.py$|_test\.py$|(^|\/)conftest\.py$/;

const MAX_EXISTING_BYTES = 1024 * 1024;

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

function checksWalls(filePath: string, marker: CommentMarker): marker is ParsedMarker {
  if (marker === '//') return true;
  return marker === '#' && PYTHON_EXTENSIONS.has(path.extname(filePath).toLowerCase());
}

function checksNames(filePath: string): boolean {
  return commentMarkerFor(filePath) !== null && NAME_CHECKED_EXTENSIONS.has(path.extname(filePath).toLowerCase());
}

function newContentOf(toolName: string, toolInput: ToolInput): string[] {
  if (toolName === 'Write') return [toolInput.content || ''];
  if (toolName === 'Edit') return [toolInput.new_string || ''];
  if (toolName === 'MultiEdit') return (toolInput.edits || []).map(edit => edit.new_string || '');
  if (toolName === 'NotebookEdit') return toolInput.edit_mode === 'delete' || toolInput.mode === 'delete' ? [] : [toolInput.new_source || toolInput.source || ''];
  return [];
}

function readExisting(filePath: string): string {
  try {
    if (fs.statSync(filePath).size > MAX_EXISTING_BYTES) return '';
    return fs.readFileSync(filePath, 'utf8');
  } catch (error) {
    return '';
  }
}

function blankOut(text: string): string {
  return text.replace(/[^\n]/g, ' ');
}

const NON_CODE_BY_MARKER: Partial<Record<CommentMarker, RegExp>> = {
  '//': /\/\*[\s\S]*?\*\/|\/\/[^\n]*|'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`/g,
  '#': /"""[\s\S]*?"""|'''[\s\S]*?'''|#[^\n]*|'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"/g,
};
const IMPORTS_BY_MARKER: Partial<Record<CommentMarker, RegExp>> = {
  '//': /^[ \t]*import\b(?:[^;{}\n]*\{[^}]*\})?[^;\n]*;?/gm,
  '#': /^[ \t]*(?:from\s+\S+\s+)?import\b(?:[^\n(]*\([^)]*\))?[^\n]*/gm,
};

const COMMENT_OPENER_BY_MARKER: Partial<Record<CommentMarker, RegExp>> = { '//': /^\/[/*]/, '#': /^#/ };

/** Start and end offsets of each comment; a comment marker inside a string is not a comment. */
function commentRangesOf(content: string, marker: CommentMarker): TextSpan[] {
  const nonCode = NON_CODE_BY_MARKER[marker];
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
 * Replaces one-line strings and template literals with spaces, so a comment marker inside one is not read as a comment.
 * Triple-quoted strings stay, because the comment checks judge docstrings. Line and column positions are preserved.
 */
function blankStringLiterals(content: string, marker: CommentMarker): string {
  const nonCode = NON_CODE_BY_MARKER[marker];
  const commentOpener = COMMENT_OPENER_BY_MARKER[marker];
  if (!nonCode || !commentOpener) return content;

  return content.replace(nonCode, text => commentOpener.test(text) || TRIPLE_QUOTED.test(text) ? text : blankOut(text));
}

/** Replaces comments, strings, and import statements with spaces; line and column positions are preserved. */
function stripNonCode(content: string, marker: CommentMarker): string {
  const nonCode = NON_CODE_BY_MARKER[marker];
  const imports = IMPORTS_BY_MARKER[marker];
  if (!nonCode || !imports) return content;

  return content.replace(nonCode, blankOut).replace(imports, blankOut);
}

export type { CommentMarker, ParsedMarker, TextSpan, TextEdit, ToolInput, HookPayload };

export {
  commentMarkerFor,
  isTestFile,
  checksWalls,
  checksNames,
  newContentOf,
  readExisting,
  stripNonCode,
  blankStringLiterals,
  commentRangesOf,
  indentedBlockEndIndex,
};
