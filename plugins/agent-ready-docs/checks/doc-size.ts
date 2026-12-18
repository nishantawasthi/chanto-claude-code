import fs from 'node:fs';
import path from 'node:path';

export const MAX_DOC_BYTES = 50 * 1024;
const ONE_FILE_MARKER = '<!-- one-file:';
const MARKER_SEARCH_LINES = 5;
const BYTES_PER_KB = 1024;
const RECORD_FOLDERS = new Set(['sources', 'history']);

export function isProjectDoc(filePath: string): boolean {
  const segments = path.resolve(filePath).split(/[\\/]/);
  const docsIndex = segments.lastIndexOf('docs');
  if (docsIndex === -1 || path.extname(filePath).toLowerCase() !== '.md') return false;

  return !segments.slice(docsIndex + 1).some(segment => RECORD_FOLDERS.has(segment));
}

function isMarkedOneFile(filePath: string): boolean {
  const openingLines = fs.readFileSync(filePath, 'utf8').split('\n', MARKER_SEARCH_LINES);
  return openingLines.some(line => line.trim().startsWith(ONE_FILE_MARKER));
}

/** The reason a doc must split, or null when it may stay one file. */
export function oversizeReason(filePath: string): string | null {
  if (!isProjectDoc(filePath) || !fs.existsSync(filePath)) return null;

  const sizeBytes = fs.statSync(filePath).size;
  if (sizeBytes <= MAX_DOC_BYTES || isMarkedOneFile(filePath)) return null;

  const sizeKb = Math.round(sizeBytes / BYTES_PER_KB);
  return `${filePath} is ${sizeKb} KB, past the 50 KB a doc may hold (project-docs skill, "A doc past about 50 KB"). ` +
    'Split it into a folder of the same name beside it and keep this file as the index, checking that every fact survives. ' +
    'A doc that must stay one file says so with <!-- one-file: the reason --> in its first lines.';
}

export function oversizedDocsIn(folder: string): string[] {
  const markdownPaths = fs.readdirSync(folder, { recursive: true, encoding: 'utf8' })
    .filter(relativePath => relativePath.toLowerCase().endsWith('.md'))
    .map(relativePath => path.join(folder, relativePath));

  return markdownPaths.map(oversizeReason).filter(reason => reason !== null);
}
