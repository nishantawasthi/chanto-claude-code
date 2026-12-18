import fs from 'node:fs';
import path from 'node:path';
import type { CapEntry } from './caps-log.ts';
import { removeOldPaths } from './old-files.ts';
import { oldestKeptMsOf } from './saved-results.ts';

const TOTALS_FILE_SUFFIX = '.json';
// Ends past the totals suffix, so the board never reads a file still being written; the process id keeps two hooks of one session apart.
const WRITING_FILE_SUFFIX = `${TOTALS_FILE_SUFFIX}.writing`;

export type SessionTotals = {
  sessionId: string,
  caps: number,
  charactersKeptOut: number,
  readBacks: number,
  wholeUses: number,
  updatedAt: string,
};

function emptyTotalsOf(sessionId: string): SessionTotals {
  return { sessionId, caps: 0, charactersKeptOut: 0, readBacks: 0, wholeUses: 0, updatedAt: '' };
}

function readTotals(totalsPath: string, sessionId: string): SessionTotals {
  if (!fs.existsSync(totalsPath)) return emptyTotalsOf(sessionId);

  try {
    const storedTotals: Partial<SessionTotals> = JSON.parse(fs.readFileSync(totalsPath, 'utf8'));
    return { ...emptyTotalsOf(sessionId), ...storedTotals };
  } catch {
    // A corrupt totals file would fail every later cap of the session, so the count starts again from empty.
    return emptyTotalsOf(sessionId);
  }
}

function totalsAfter(totals: SessionTotals, capEntry: CapEntry): SessionTotals {
  const isCap = capEntry.kind === 'cap';

  return {
    ...totals,
    caps: totals.caps + (isCap ? 1 : 0),
    charactersKeptOut: totals.charactersKeptOut + (isCap ? capEntry.charactersBefore - capEntry.charactersAfter : 0),
    readBacks: totals.readBacks + (capEntry.kind === 'read-back' ? 1 : 0),
    wholeUses: totals.wholeUses + (capEntry.kind === 'whole' ? 1 : 0),
    updatedAt: capEntry.time,
  };
}

export function addToSessionTotals(totalsFolder: string, capEntry: CapEntry): void {
  const totalsPath = path.join(totalsFolder, `${capEntry.sessionId}${TOTALS_FILE_SUFFIX}`);
  const writingPath = path.join(totalsFolder, `${capEntry.sessionId}.${process.pid}${WRITING_FILE_SUFFIX}`);
  const totals = totalsAfter(readTotals(totalsPath, capEntry.sessionId), capEntry);

  fs.mkdirSync(totalsFolder, { recursive: true });
  fs.writeFileSync(writingPath, JSON.stringify(totals));
  fs.renameSync(writingPath, totalsPath);
}

export function pruneOldTotals(totalsFolder: string, currentSessionId: string, daysKept: number, nowMs: number): unknown[] {
  const otherTotalsPaths = fs.readdirSync(totalsFolder)
    .filter(fileName => fileName.endsWith(TOTALS_FILE_SUFFIX) && fileName !== `${currentSessionId}${TOTALS_FILE_SUFFIX}`)
    .map(fileName => path.join(totalsFolder, fileName));

  return removeOldPaths(otherTotalsPaths, oldestKeptMsOf(daysKept, nowMs));
}
