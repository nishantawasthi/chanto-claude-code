const fs = require('fs');
const path = require('path');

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

const PYTHON_EXTENSIONS = new Set(['.py', '.pyi']);
const NAME_CHECKED_EXTENSIONS = new Set(['.js', '.jsx', '.mjs', '.cjs', '.ts', '.tsx', '.mts', '.cts',
  '.vue', '.svelte', '.astro', '.py', '.pyi']);

const TEST_FILE = /\.(spec|test|e2e-spec)\.[cm]?[jt]sx?$|(^|\/)(__tests__|e2e|tests?)\/|(^|\/)test_[^/]*\.py$|_test\.py$|(^|\/)conftest\.py$/;

const MAX_EXISTING_BYTES = 1024 * 1024;

/** Windows paths arrive with backslashes; the path patterns are written with forward slashes. */
function forwardSlashed(filePath) {
  return filePath.replace(/\\/g, '/');
}

function commentMarkerFor(filePath) {
  const extension = path.extname(filePath).toLowerCase();
  if (SKIP_EXTENSIONS.has(extension)) return null;
  if (SKIP_PATH.test(forwardSlashed(filePath))) return null;

  for (const [marker, extensions] of Object.entries(MARKER_BY_EXTENSION)) {
    if (extensions.includes(extension)) return marker;
  }
  return null;
}

function isTestFile(filePath) {
  return TEST_FILE.test(forwardSlashed(filePath));
}

function checksWalls(filePath) {
  const marker = commentMarkerFor(filePath);
  if (marker === '//') return true;
  return marker === '#' && PYTHON_EXTENSIONS.has(path.extname(filePath).toLowerCase());
}

function checksNames(filePath) {
  return commentMarkerFor(filePath) !== null && NAME_CHECKED_EXTENSIONS.has(path.extname(filePath).toLowerCase());
}

function newContentOf(toolName, toolInput) {
  if (toolName === 'Write') return [toolInput.content || ''];
  if (toolName === 'Edit') return [toolInput.new_string || ''];
  if (toolName === 'MultiEdit') return (toolInput.edits || []).map(edit => edit.new_string || '');
  if (toolName === 'NotebookEdit') return toolInput.edit_mode === 'delete' || toolInput.mode === 'delete' ? [] : [toolInput.new_source || toolInput.source || ''];
  return [];
}

function readExisting(filePath) {
  try {
    if (fs.statSync(filePath).size > MAX_EXISTING_BYTES) return '';
    return fs.readFileSync(filePath, 'utf8');
  } catch (error) {
    return '';
  }
}

function blankOut(text) {
  return text.replace(/[^\n]/g, ' ');
}

const NON_CODE_BY_MARKER = {
  '//': /\/\*[\s\S]*?\*\/|\/\/[^\n]*|'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`/g,
  '#': /"""[\s\S]*?"""|'''[\s\S]*?'''|#[^\n]*|'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"/g,
};
const IMPORTS_BY_MARKER = {
  '//': /^[ \t]*import\b(?:[^;{}\n]*\{[^}]*\})?[^;\n]*;?/gm,
  '#': /^[ \t]*(?:from\s+\S+\s+)?import\b(?:[^\n(]*\([^)]*\))?[^\n]*/gm,
};

const COMMENT_OPENER_BY_MARKER = { '//': /^\/[/*]/, '#': /^#/ };

/** Start and end offsets of each comment; a comment marker inside a string is not a comment. */
function commentRangesOf(content, marker) {
  const nonCode = NON_CODE_BY_MARKER[marker];
  if (!nonCode) return [];

  return [...content.matchAll(nonCode)]
    .filter(([text]) => COMMENT_OPENER_BY_MARKER[marker].test(text))
    .map(match => ({ start: match.index, end: match.index + match[0].length }));
}

/** The index of the last line of the block indented deeper than `headerIndent` that starts after `headerIndex`. */
function indentedBlockEndIndex(codeLines, headerIndex, headerIndent) {
  let lastBodyIndex = headerIndex;

  for (let index = headerIndex + 1; index < codeLines.length; index++) {
    if (codeLines[index].trim() === '') continue;
    if (codeLines[index].search(/\S/) <= headerIndent) break;
    lastBodyIndex = index;
  }
  return lastBodyIndex;
}

/** Replaces comments, strings, and import statements with spaces; line and column positions are preserved. */
function stripNonCode(content, marker) {
  const nonCode = NON_CODE_BY_MARKER[marker];
  if (!nonCode) return content;
  return content.replace(nonCode, blankOut).replace(IMPORTS_BY_MARKER[marker], blankOut);
}

module.exports = {
  commentMarkerFor,
  isTestFile,
  checksWalls,
  checksNames,
  newContentOf,
  readExisting,
  stripNonCode,
  commentRangesOf,
  indentedBlockEndIndex,
};
