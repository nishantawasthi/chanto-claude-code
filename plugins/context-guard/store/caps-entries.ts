import fs from 'node:fs';
import path from 'node:path';
import { CAP_KINDS, CAP_SCOPES, CAPS_LOG_NAME, REPORT_DAYS } from './caps-log.ts';
import type { CapEntry, CapKind, CapScope } from './caps-log.ts';

const MILLISECONDS_PER_DAY = 86_400_000;
const DAYS_BETWEEN_PRUNES = 1;

function isCapKind(value: unknown): value is CapKind {
  return CAP_KINDS.some(capKind => capKind === value);
}

function isCapScope(value: unknown): value is CapScope {
  return CAP_SCOPES.some(capScope => capScope === value);
}

function isCapEntry(parsed: unknown): parsed is CapEntry {
  if (typeof parsed !== 'object' || parsed === null) return false;

  const { time, sessionId, toolUseId, scope, kind, charactersBefore, charactersAfter } = parsed as Record<string, unknown>; // each field is checked below
  return typeof time === 'string' && !Number.isNaN(Date.parse(time))
    && typeof sessionId === 'string'
    && typeof toolUseId === 'string'
    && (scope === undefined || isCapScope(scope))
    && isCapKind(kind)
    && typeof charactersBefore === 'number'
    && typeof charactersAfter === 'number';
}

function parseCapEntry(line: string): CapEntry | undefined {
  try {
    const parsed: unknown = JSON.parse(line);
    return isCapEntry(parsed) ? parsed : undefined;
  } catch {
    // A line cut short by a crash or a full disk is skipped, so the rest of the log still reads.
    return undefined;
  }
}

function capLogLinesOf(capsLogPath: string): string[] {
  if (!fs.existsSync(capsLogPath)) return [];

  return fs.readFileSync(capsLogPath, 'utf8').split('\n').filter(line => line.trim() !== '');
}

export function readCapEntries(dataFolder: string): CapEntry[] {
  return capLogLinesOf(path.join(dataFolder, CAPS_LOG_NAME)).flatMap(line => parseCapEntry(line) ?? []);
}

/** Rewrites the log about once a day, because a line another hook adds during the rewrite is lost; the report skips expired lines itself. */
export function pruneCapsLog(dataFolder: string, nowMs: number): void {
  const capsLogPath = path.join(dataFolder, CAPS_LOG_NAME);
  const oldestShownMs = nowMs - REPORT_DAYS * MILLISECONDS_PER_DAY;
  const pruneDueMs = oldestShownMs - DAYS_BETWEEN_PRUNES * MILLISECONDS_PER_DAY;

  const capEntries = readCapEntries(dataFolder);
  if (capEntries.every(({ time }) => Date.parse(time) >= pruneDueMs)) return;

  const keptEntries = capEntries.filter(({ time }) => Date.parse(time) >= oldestShownMs);
  const writingPath = `${capsLogPath}.${process.pid}.writing`;
  fs.writeFileSync(writingPath, keptEntries.map(capEntry => `${JSON.stringify(capEntry)}\n`).join(''));
  fs.renameSync(writingPath, capsLogPath);
}
