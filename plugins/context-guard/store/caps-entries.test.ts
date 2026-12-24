import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { pruneCapsLog, readCapEntries } from './caps-entries.ts';

const goodEntry = { time: '2026-12-18T09:00:00.000Z', sessionId: 's1', toolUseId: 'toolu_1', kind: 'cap', charactersBefore: 20_000, charactersAfter: 8_000 };

function dataFolderWithLog(lines: string[]): string {
  const dataFolder = fs.mkdtempSync(path.join(os.tmpdir(), 'caps-entries-'));
  fs.writeFileSync(path.join(dataFolder, 'caps.jsonl'), lines.map(line => `${line}\n`).join(''));
  return dataFolder;
}

test('readCapEntries skips a half-written line and lines that are not log entries', () => {
  const dataFolder = dataFolderWithLog([
    JSON.stringify(goodEntry),
    '{"time": "2026-12-18T09:00:00.000Z", "sessionId": "s1", "tool',
    JSON.stringify({ ...goodEntry, time: undefined }),
    JSON.stringify({ ...goodEntry, kind: 'unknown' }),
    'null',
    JSON.stringify({ ...goodEntry, toolUseId: 'toolu_2' }),
  ]);

  assert.deepEqual(readCapEntries(dataFolder).map(capEntry => capEntry.toolUseId), ['toolu_1', 'toolu_2']);
});

test('readCapEntries returns nothing when there is no log yet', () => {
  assert.deepEqual(readCapEntries(path.join(os.tmpdir(), 'caps-entries-missing')), []);
});

test('pruneCapsLog drops entries older than the report window and keeps the newer ones', () => {
  const nowMs = Date.parse('2026-12-18T12:00:00Z');
  const oldEntry = { ...goodEntry, time: '2026-11-01T09:00:00.000Z', toolUseId: 'toolu_old' };
  const dataFolder = dataFolderWithLog([JSON.stringify(oldEntry), JSON.stringify(goodEntry), 'half a line']);

  pruneCapsLog(dataFolder, nowMs);

  assert.deepEqual(readCapEntries(dataFolder).map(capEntry => capEntry.toolUseId), ['toolu_1']);
  assert.equal(fs.readFileSync(path.join(dataFolder, 'caps.jsonl'), 'utf8'), `${JSON.stringify(goodEntry)}\n`);
});

test('pruneCapsLog leaves the log as it is until an entry is a day past the report window', () => {
  const justExpiredEntry = { ...goodEntry, time: '2026-12-04T09:00:00.000Z' };
  const dataFolder = dataFolderWithLog([JSON.stringify(justExpiredEntry), JSON.stringify(goodEntry)]);
  const logBefore = fs.readFileSync(path.join(dataFolder, 'caps.jsonl'), 'utf8');

  pruneCapsLog(dataFolder, Date.parse('2026-12-18T12:00:00Z'));

  assert.equal(fs.readFileSync(path.join(dataFolder, 'caps.jsonl'), 'utf8'), logBefore);
});
