import fs from 'node:fs';
import path from 'node:path';

const RECORD_FOLDERS = new Set(['sources', 'history']);
const INSTALLED_PACKAGES_FOLDER = 'node_modules';

type DocsPlace = 'outside' | 'project-doc' | 'record';

function docsPlaceOf(filePath: string): DocsPlace {
  const folders = path.resolve(filePath).split(/[\\/]/).slice(0, -1);
  const docsIndex = folders.lastIndexOf('docs');
  if (docsIndex === -1) return 'outside';

  return folders.slice(docsIndex + 1).some(folder => RECORD_FOLDERS.has(folder)) ? 'record' : 'project-doc';
}

function isMarkdown(filePath: string): boolean {
  return path.extname(filePath).toLowerCase() === '.md';
}

export function isProjectDoc(filePath: string): boolean {
  return isMarkdown(filePath) && docsPlaceOf(filePath) === 'project-doc';
}

export function isProjectDocOrReadme(filePath: string): boolean {
  const isReadme = path.basename(filePath).toLowerCase() === 'readme.md';

  return isProjectDoc(filePath) || (isReadme && docsPlaceOf(filePath) === 'outside');
}

/** Lists the Markdown files among the paths and inside every folder among them, installed packages left out. */
export function markdownFilesIn(paths: string[]): string[] {
  const filePaths = paths.flatMap(givenPath => {
    if (!fs.statSync(givenPath).isDirectory()) return [givenPath];

    return fs.readdirSync(givenPath, { recursive: true, encoding: 'utf8' })
      .filter(relativePath => !relativePath.split(path.sep).includes(INSTALLED_PACKAGES_FOLDER))
      .map(relativePath => path.join(givenPath, relativePath));
  });

  return filePaths.filter(isMarkdown);
}
