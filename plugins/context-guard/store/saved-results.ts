import fs from 'node:fs';
import path from 'node:path';
import { removeOldPaths } from './old-files.ts';

const DAY_MS = 24 * 60 * 60 * 1000;

export function savedResultPath(resultsFolder: string, sessionId: string, toolUseId: string): string {
  return path.join(resultsFolder, sessionId, `${toolUseId}.txt`);
}

export function saveResult(savedFilePath: string, savedFileText: string): void {
  fs.mkdirSync(path.dirname(savedFilePath), { recursive: true });
  fs.writeFileSync(savedFilePath, savedFileText);
}

export const oldestKeptMsOf = (daysKept: number, nowMs: number): number => nowMs - daysKept * DAY_MS;

export function pruneOldSessions(resultsFolder: string, currentSessionId: string, daysKept: number, nowMs: number): unknown[] {
  const otherSessionFolders = fs.readdirSync(resultsFolder, { withFileTypes: true })
    .filter(entry => entry.isDirectory() && entry.name !== currentSessionId)
    .map(entry => path.join(resultsFolder, entry.name));

  return removeOldPaths(otherSessionFolders, oldestKeptMsOf(daysKept, nowMs));
}
