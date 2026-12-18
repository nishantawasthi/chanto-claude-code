import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { CapEntry } from './caps-log.ts';
import { addToSessionTotals } from './session-totals.ts';

const capEntry: CapEntry = { time: '2026-12-18T09:00:00.000Z', sessionId: 'session-1', toolUseId: 'toolu_1', kind: 'cap', charactersBefore: 20_000, charactersAfter: 8_000 };

test('a corrupt totals file starts the session count again instead of failing the cap', () => {
  const totalsFolder = fs.mkdtempSync(path.join(os.tmpdir(), 'session-totals-'));
  const totalsPath = path.join(totalsFolder, 'session-1.json');
  fs.writeFileSync(totalsPath, '{"caps": 3, "charactersKe');

  addToSessionTotals(totalsFolder, capEntry);

  assert.deepEqual(JSON.parse(fs.readFileSync(totalsPath, 'utf8')), { sessionId: 'session-1', caps: 1, charactersKeptOut: 12_000, readBacks: 0, wholeUses: 0, updatedAt: capEntry.time });
});

test('writing a totals file leaves only the finished file in the folder', () => {
  const totalsFolder = fs.mkdtempSync(path.join(os.tmpdir(), 'session-totals-'));

  addToSessionTotals(totalsFolder, capEntry);

  assert.deepEqual(fs.readdirSync(totalsFolder), ['session-1.json']);
});
