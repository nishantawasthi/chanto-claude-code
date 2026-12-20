import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { CapEntry } from '../store/caps-log.ts';
import { formatCapsReport, summarizeCaps } from './caps-summary.ts';

const NOW_MS = Date.parse('2026-12-18T12:00:00Z');

function capEntryOf(time: string, sessionId: string, kind: CapEntry['kind'], charactersBefore = 0, charactersAfter = 0): CapEntry {
  return { time, sessionId, toolUseId: 'toolu_1', kind, charactersBefore, charactersAfter };
}

test('summarizeCaps counts caps, characters kept out, read-backs and whole uses per day and per session', () => {
  const capEntries = [
    capEntryOf('2026-12-17T09:00:00Z', 'aaaa1111-2222-3333', 'cap', 30_000, 8_000),
    capEntryOf('2026-12-18T09:00:00Z', 'aaaa1111-2222-3333', 'read-back'),
    capEntryOf('2026-12-18T10:00:00Z', 'bbbb1111-2222-3333', 'cap', 12_000, 8_000),
    capEntryOf('2026-12-18T11:00:00Z', 'bbbb1111-2222-3333', 'whole'),
  ];

  const summary = summarizeCaps(capEntries, NOW_MS, 14);

  assert.deepEqual(summary.total, { caps: 2, charactersKeptOut: 26_000, readBacks: 1, wholeUses: 1, notes: 0 });
  assert.deepEqual(summary.days.map(day => [day.label, day.caps, day.charactersKeptOut]), [['2026-12-17', 1, 22_000], ['2026-12-18', 1, 4_000]]);
  assert.deepEqual(summary.sessions.map(session => [session.label, session.charactersKeptOut]), [['aaaa1111', 22_000], ['bbbb1111', 4_000]]);
});

test('summarizeCaps groups days by the local date', () => {
  const lateEvening = new Date(2026, 11, 17, 23, 30).toISOString();
  const earlyMorning = new Date(2026, 11, 18, 0, 30).toISOString();
  const capEntries = [capEntryOf(lateEvening, 's1', 'cap', 20_000, 8_000), capEntryOf(earlyMorning, 's1', 'cap', 20_000, 8_000)];

  assert.deepEqual(summarizeCaps(capEntries, NOW_MS, 14).days.map(day => [day.label, day.caps]), [['2026-12-17', 1], ['2026-12-18', 1]]);
});

test('summarizeCaps leaves out entries older than the days shown', () => {
  const capEntries = [capEntryOf('2026-11-01T09:00:00Z', 'old-session', 'cap', 30_000, 8_000)];

  assert.deepEqual(summarizeCaps(capEntries, NOW_MS, 14).total, { caps: 0, charactersKeptOut: 0, readBacks: 0, wholeUses: 0, notes: 0 });
});

test('summarizeCaps counts main and agent apart, older lines as unknown, and whole-read notes', () => {
  const capEntries: CapEntry[] = [
    { ...capEntryOf('2026-12-18T09:00:00Z', 's1', 'cap', 20_000, 8_000), scope: 'main' },
    { ...capEntryOf('2026-12-18T09:01:00Z', 's1', 'cap', 10_000, 4_000), scope: 'agent' },
    { ...capEntryOf('2026-12-18T09:02:00Z', 's1', 'note'), scope: 'agent' },
    capEntryOf('2026-12-18T09:03:00Z', 's1', 'cap', 12_000, 8_000),
  ];

  const scopes = summarizeCaps(capEntries, NOW_MS, 14).scopes;

  assert.deepEqual(scopes.map(scope => [scope.label, scope.caps, scope.charactersKeptOut, scope.notes]), [['main', 1, 12_000, 0], ['agent', 1, 6_000, 1], ['unknown', 1, 4_000, 0]]);
});

test('summarizeCaps lists the scopes as main, agent, unknown whatever order the lines came in', () => {
  const capEntries: CapEntry[] = [
    capEntryOf('2026-12-18T09:00:00Z', 's1', 'cap', 12_000, 8_000),
    { ...capEntryOf('2026-12-18T09:01:00Z', 's1', 'cap', 10_000, 4_000), scope: 'agent' },
    { ...capEntryOf('2026-12-18T09:02:00Z', 's1', 'cap', 20_000, 8_000), scope: 'main' },
  ];

  assert.deepEqual(summarizeCaps(capEntries, NOW_MS, 14).scopes.map(scope => scope.label), ['main', 'agent', 'unknown']);
});

test('formatCapsReport says so when nothing happened in the days shown', () => {
  const report = formatCapsReport(summarizeCaps([], NOW_MS, 14), 14);

  assert.match(report, /No script result was capped/);
});

test('formatCapsReport gives the read-backs per cap', () => {
  const capEntries = [capEntryOf('2026-12-18T09:00:00Z', 's1', 'cap', 20_000, 8_000), capEntryOf('2026-12-18T09:05:00Z', 's1', 'read-back')];

  assert.match(formatCapsReport(summarizeCaps(capEntries, NOW_MS, 14), 14), /1 read-backs \(1\.00 per cap\)/);
});

test('formatCapsReport shows the main or agent table with its whole-read notes column and the total line', () => {
  const capEntries: CapEntry[] = [
    { ...capEntryOf('2026-12-18T09:00:00Z', 'aaaa1111-2222', 'cap', 20_000, 8_000), scope: 'main' },
    { ...capEntryOf('2026-12-18T09:01:00Z', 'aaaa1111-2222', 'cap', 10_000, 4_000), scope: 'agent' },
    { ...capEntryOf('2026-12-18T09:01:30Z', 'aaaa1111-2222', 'note'), scope: 'agent' },
    { ...capEntryOf('2026-12-18T09:02:00Z', 'aaaa1111-2222', 'read-back'), scope: 'agent' },
  ];

  const report = formatCapsReport(summarizeCaps(capEntries, NOW_MS, 14), 14);

  assert.match(report, /^Last 14 days: 2 caps kept 18,000 characters out of context, with 1 read-backs \(0\.50 per cap\), 0 whole uses and 1 whole-read notes to agents\./);
  assert.ok(report.includes(
    '| Main or agent | Caps | Characters kept out | Read-backs | Whole uses | Whole-read notes |\n|---|---|---|---|---|---|\n| main | 1 | 12,000 | 0 | 0 | 0 |\n| agent | 1 | 6,000 | 1 | 0 | 1 |',
  ), report);
});
