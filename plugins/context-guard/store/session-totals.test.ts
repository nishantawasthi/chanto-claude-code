import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { CapEntry } from './caps-log.ts';
import { writeSessionTotals } from './session-totals.ts';

const capEntry: CapEntry = { time: '2026-12-18T09:00:00.000Z', sessionId: 'session-1', toolUseId: 'toolu_1', kind: 'cap', charactersBefore: 20_000, charactersAfter: 8_000 };

test('the totals count the session again from the log, whatever the file held before', () => {
  const totalsFolder = fs.mkdtempSync(path.join(os.tmpdir(), 'session-totals-'));
  const totalsPath = path.join(totalsFolder, 'session-1.json');
  fs.writeFileSync(totalsPath, '{"caps": 3, "charactersKe');

  const readBackEntry: CapEntry = { ...capEntry, time: '2026-12-18T10:00:00.000Z', kind: 'read-back' };
  const otherSessionEntry: CapEntry = { ...capEntry, time: '2026-12-18T11:00:00.000Z', sessionId: 'session-2' };
  writeSessionTotals(totalsFolder, 'session-1', [capEntry, capEntry, readBackEntry, otherSessionEntry]);

  assert.deepEqual(JSON.parse(fs.readFileSync(totalsPath, 'utf8')), { sessionId: 'session-1', caps: 2, charactersKeptOut: 24_000, readBacks: 1, wholeUses: 0, updatedAt: readBackEntry.time });
});

test('writing a totals file leaves only the finished file in the folder', () => {
  const totalsFolder = fs.mkdtempSync(path.join(os.tmpdir(), 'session-totals-'));

  writeSessionTotals(totalsFolder, 'session-1', [capEntry]);

  assert.deepEqual(fs.readdirSync(totalsFolder), ['session-1.json']);
});
