import fs from 'node:fs';
import path from 'node:path';

export const CAPS_LOG_NAME = 'caps.jsonl';
export const REPORT_DAYS = 14;
const ERRORS_LOG_NAME = 'errors.log';
const UNKNOWN_ID = '-';

export const CAP_KINDS = ['cap', 'read-back', 'whole', 'note'] as const;

export type CapKind = (typeof CAP_KINDS)[number];

export const CAP_SCOPES = ['main', 'agent'] as const;

export type CapScope = (typeof CAP_SCOPES)[number];

export type CapEntry = {
  time: string,
  sessionId: string,
  toolUseId: string,
  scope?: CapScope,
  kind: CapKind,
  charactersBefore: number,
  charactersAfter: number,
};

export type LoggedIds = { sessionId?: string, toolUseId?: string };

function appendLine(dataFolder: string, logName: string, line: string): void {
  fs.mkdirSync(dataFolder, { recursive: true });
  fs.appendFileSync(path.join(dataFolder, logName), `${line}\n`);
}

export function appendCapEntry(dataFolder: string, capEntry: CapEntry): void {
  appendLine(dataFolder, CAPS_LOG_NAME, JSON.stringify(capEntry));
}

function errorCodeOf(error: unknown): string {
  const code = error instanceof Error && 'code' in error ? error.code : undefined;
  return typeof code === 'string' ? ` ${code}` : '';
}

// Only the error's name and code are kept, because its message can quote the script's text or a file path.
export function appendFailure(dataFolder: string | undefined, { sessionId, toolUseId }: LoggedIds, error: unknown, now: Date): void {
  if (!dataFolder) return;

  const errorName = error instanceof Error ? error.name : typeof error;
  const line = `${now.toISOString()} session=${sessionId ?? UNKNOWN_ID} tool_use=${toolUseId ?? UNKNOWN_ID} ${errorName}${errorCodeOf(error)}`;
  try {
    appendLine(dataFolder, ERRORS_LOG_NAME, line);
  } catch {
    // Nowhere is left to record a failure to write the errors log, and the hook must still exit cleanly.
  }
}
