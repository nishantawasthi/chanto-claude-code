import type { CapEntry } from '../store/caps-log.ts';

const MILLISECONDS_PER_DAY = 86_400_000;
const SHORT_SESSION_ID_LENGTH = 8;

export type CapCounts = { caps: number, charactersKeptOut: number, readBacks: number, wholeUses: number, notes: number };

export type CountedRow = CapCounts & { label: string };

export type CapsSummary = { days: CountedRow[], scopes: CountedRow[], sessions: CountedRow[], total: CapCounts };

// Lines written before version 1.1.0 kept no scope.
const UNKNOWN_SCOPE_LABEL = 'unknown';
const SCOPE_ORDER = ['main', 'agent', UNKNOWN_SCOPE_LABEL];

function scopeRankOf(label: string): number {
  return SCOPE_ORDER.indexOf(label);
}

function emptyCounts(): CapCounts {
  return { caps: 0, charactersKeptOut: 0, readBacks: 0, wholeUses: 0, notes: 0 };
}

function addEntry(counts: CapCounts, capEntry: CapEntry): void {
  if (capEntry.kind === 'cap') {
    counts.caps += 1;
    counts.charactersKeptOut += capEntry.charactersBefore - capEntry.charactersAfter;
  }

  if (capEntry.kind === 'read-back') counts.readBacks += 1;
  if (capEntry.kind === 'whole') counts.wholeUses += 1;
  if (capEntry.kind === 'note') counts.notes += 1;
}

function localDateOf(time: string): string {
  const date = new Date(time);
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');

  return `${date.getFullYear()}-${month}-${day}`;
}

function countBy(capEntries: CapEntry[], labelOf: (capEntry: CapEntry) => string): CountedRow[] {
  const countsByLabel = new Map<string, CapCounts>();
  for (const capEntry of capEntries) {
    const label = labelOf(capEntry);
    const counts = countsByLabel.get(label) ?? emptyCounts();
    addEntry(counts, capEntry);
    countsByLabel.set(label, counts);
  }

  return [...countsByLabel].map(([label, counts]) => ({ label, ...counts }));
}

export function summarizeCaps(capEntries: CapEntry[], nowMs: number, daysShown: number): CapsSummary {
  const oldestShownMs = nowMs - daysShown * MILLISECONDS_PER_DAY;
  const shownEntries = capEntries.filter(capEntry => Date.parse(capEntry.time) >= oldestShownMs);
  const total = emptyCounts();
  for (const capEntry of shownEntries) addEntry(total, capEntry);

  const days = countBy(shownEntries, capEntry => localDateOf(capEntry.time)).sort((left, right) => left.label.localeCompare(right.label));
  const scopes = countBy(shownEntries, capEntry => capEntry.scope ?? UNKNOWN_SCOPE_LABEL).sort((left, right) => scopeRankOf(left.label) - scopeRankOf(right.label));
  const sessions = countBy(shownEntries, capEntry => capEntry.sessionId.slice(0, SHORT_SESSION_ID_LENGTH)).sort((left, right) => right.charactersKeptOut - left.charactersKeptOut);

  return { days, scopes, sessions, total };
}

function tableOf(firstColumn: string, rows: CountedRow[]): string {
  const header = `| ${firstColumn} | Caps | Characters kept out | Read-backs | Whole uses | Whole-read notes |\n|---|---|---|---|---|---|`;
  const lines = rows.map(row => `| ${row.label} | ${row.caps} | ${row.charactersKeptOut.toLocaleString('en-US')} | ${row.readBacks} | ${row.wholeUses} | ${row.notes} |`);

  return [header, ...lines].join('\n');
}

export function formatCapsReport({ days, scopes, sessions, total }: CapsSummary, daysShown: number): string {
  if (days.length === 0) return `No script result was capped, read back or kept whole in the last ${daysShown} days.`;

  const readBacksPerCap = total.caps === 0 ? 0 : total.readBacks / total.caps;
  const totalLine = `Last ${daysShown} days: ${total.caps} caps kept ${total.charactersKeptOut.toLocaleString('en-US')} characters out of context, with ${total.readBacks} read-backs (${readBacksPerCap.toFixed(2)} per cap), ${total.wholeUses} whole uses and ${total.notes} whole-read notes to agents.`;

  return [totalLine, tableOf('Day', days), tableOf('Main or agent', scopes), tableOf('Session', sessions)].join('\n\n');
}
