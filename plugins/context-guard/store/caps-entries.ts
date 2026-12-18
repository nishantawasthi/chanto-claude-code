import fs from 'node:fs';
import path from 'node:path';
import { CAP_KINDS, CAPS_LOG_NAME } from './caps-log.ts';
import type { CapEntry, CapKind } from './caps-log.ts';

function isCapKind(value: unknown): value is CapKind {
  return CAP_KINDS.some(capKind => capKind === value);
}

function isCapEntry(parsed: unknown): parsed is CapEntry {
  if (typeof parsed !== 'object' || parsed === null) return false;

  const { time, sessionId, toolUseId, kind, charactersBefore, charactersAfter } = parsed as Record<string, unknown>; // each field is checked below
  return typeof time === 'string' && !Number.isNaN(Date.parse(time))
    && typeof sessionId === 'string'
    && typeof toolUseId === 'string'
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
