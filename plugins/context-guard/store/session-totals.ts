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

function sessionTotalsOf(sessionId: string, capEntries: CapEntry[]): SessionTotals {
  const sessionEntries = capEntries.filter(capEntry => capEntry.sessionId === sessionId);
  const caps = sessionEntries.filter(({ kind }) => kind === 'cap');

  return {
    sessionId,
    caps: caps.length,
    charactersKeptOut: caps.reduce((sum, { charactersBefore, charactersAfter }) => sum + charactersBefore - charactersAfter, 0),
    readBacks: sessionEntries.filter(({ kind }) => kind === 'read-back').length,
    wholeUses: sessionEntries.filter(({ kind }) => kind === 'whole').length,
    updatedAt: sessionEntries.at(-1)?.time ?? '',
  };
}

/** Counts the session again from the log each time, so a count two hooks wrote at once is right again at the next cap, and entries pruned from the log leave the totals. */
export function writeSessionTotals(totalsFolder: string, sessionId: string, capEntries: CapEntry[]): void {
  const totalsPath = path.join(totalsFolder, `${sessionId}${TOTALS_FILE_SUFFIX}`);
  const writingPath = path.join(totalsFolder, `${sessionId}.${process.pid}${WRITING_FILE_SUFFIX}`);

  fs.mkdirSync(totalsFolder, { recursive: true });
  fs.writeFileSync(writingPath, JSON.stringify(sessionTotalsOf(sessionId, capEntries)));
  fs.renameSync(writingPath, totalsPath);
}

export function pruneOldTotals(totalsFolder: string, currentSessionId: string, daysKept: number, nowMs: number): unknown[] {
  const otherTotalsPaths = fs.readdirSync(totalsFolder)
    .filter(fileName => fileName.endsWith(TOTALS_FILE_SUFFIX) && fileName !== `${currentSessionId}${TOTALS_FILE_SUFFIX}`)
    .map(fileName => path.join(totalsFolder, fileName));

  return removeOldPaths(otherTotalsPaths, oldestKeptMsOf(daysKept, nowMs));
}
