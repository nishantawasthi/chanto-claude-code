import fs from 'node:fs';

function hasCode(error: unknown, code: string): boolean {
  return error instanceof Error && 'code' in error && error.code === code;
}

export function removeOldPaths(paths: string[], oldestKeptMs: number): unknown[] {
  const failures: unknown[] = [];

  for (const oldPath of paths) {
    try {
      if (fs.statSync(oldPath).mtimeMs < oldestKeptMs) fs.rmSync(oldPath, { recursive: true, force: true });
    } catch (error) {
      // A path another session removed first is already gone, which is what the prune wanted.
      if (!hasCode(error, 'ENOENT')) failures.push(error);
    }
  }

  return failures;
}
