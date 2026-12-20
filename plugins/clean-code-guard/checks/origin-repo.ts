import fs from 'fs';
import path from 'path';

const originRepoByGitPath = new Map<string, string | null>();

const SECTION_HEADER = /^\s*\[/;
const ORIGIN_SECTION_HEADER = /^\s*\[remote\s+"origin"\]/;
const URL_SETTING = /^\s*url\s*=\s*"?([^"\s]+)/;
const GITHUB_REPO_IN_URL = /github\.com[:/]+([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/i;
const GITDIR_LINE = /^gitdir:\s*(.+)$/m;

function gitPathAbove(folder: string): string | null {
  for (let current = folder; ; current = path.dirname(current)) {
    const candidate = path.join(current, '.git');
    if (fs.existsSync(candidate)) return candidate;
    if (path.dirname(current) === current) return null;
  }
}

/** A worktree's .git is a file naming its own git folder, whose commondir names the folder that holds the shared config. */
function configPathOf(gitPath: string): string {
  if (fs.statSync(gitPath).isDirectory()) return path.join(gitPath, 'config');

  const gitDir = path.resolve(path.dirname(gitPath), fs.readFileSync(gitPath, 'utf8').match(GITDIR_LINE)?.[1].trim() ?? '');
  const commonDirFile = path.join(gitDir, 'commondir');
  const commonDir = fs.existsSync(commonDirFile) ? path.resolve(gitDir, fs.readFileSync(commonDirFile, 'utf8').trim()) : gitDir;
  return path.join(commonDir, 'config');
}

function originUrlOf(configText: string): string | null {
  let isInOriginSection = false;

  for (const line of configText.split('\n')) {
    if (SECTION_HEADER.test(line)) isInOriginSection = ORIGIN_SECTION_HEADER.test(line);
    const urlMatch = isInOriginSection ? line.match(URL_SETTING) : null;
    if (urlMatch) return urlMatch[1];
  }
  return null;
}

function githubRepoAt(gitPath: string): string | null {
  const originUrl = originUrlOf(fs.readFileSync(configPathOf(gitPath), 'utf8'));
  return originUrl?.match(GITHUB_REPO_IN_URL)?.[1].toLowerCase() ?? null;
}

/** The lowercased GitHub owner/repo of the origin of the repository holding filePath, or null when it is not known. */
function originRepoOf(filePath: string): string | null {
  try {
    const gitPath = gitPathAbove(path.dirname(path.resolve(filePath)));
    if (!gitPath) return null;

    if (!originRepoByGitPath.has(gitPath)) originRepoByGitPath.set(gitPath, githubRepoAt(gitPath));
    return originRepoByGitPath.get(gitPath) ?? null;
  } catch (error) {
    return null; // An unreadable git folder leaves the repo unknown, so the doc link check denies no GitHub link.
  }
}

export { originRepoOf };
