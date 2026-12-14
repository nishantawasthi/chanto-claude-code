#!/usr/bin/env node
// Stop and SubagentStop. Blocks the first stop of each agent scope that wrote enough code and asks for one
// guard --scan run. Each scope has its own state file, because the lead often stops while a background subagent is
// still writing; that subagent is reviewed at its own SubagentStop. The reviewRequested marker is appended before the
// block is printed, and the scope's file is deleted at the stop that is let through, so a scope is blocked at most
// once per run and a resumed agent is reviewed again. A subagent under the threshold is never reviewed by anyone:
// its lines do not count toward the lead's review. Always exits 0.

import fs from 'fs';
import path from 'path';
import { stateDirectory, stateFileFor } from './clean-code-track.ts';
import type { HookPayload } from './clean-code-shared.ts';

type StateEntry = { t: number, agent: string | null, event?: string, file?: string, lines?: number };
type WriteEntry = StateEntry & { file: string, lines: number };

const DEFAULT_REVIEW_LINE_THRESHOLD = 40;
const ENTRY_MAX_AGE_MS = 2 * 60 * 60 * 1000;
const STATE_FILE_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const MAX_FILES_LISTED = 6;
const guardScriptPath = path.join(import.meta.dirname, 'clean-code-guard.ts');

function reviewLineThreshold(): number {
  return Number(process.env.CLEAN_CODE_REVIEW_LINES) || DEFAULT_REVIEW_LINE_THRESHOLD;
}

function readEntries(stateFile: string): StateEntry[] {
  const oldestAllowed = Date.now() - ENTRY_MAX_AGE_MS;
  const entries: StateEntry[] = [];

  for (const line of fs.readFileSync(stateFile, 'utf8').split('\n')) {
    try {
      const entry: StateEntry = JSON.parse(line);
      if (entry.t >= oldestAllowed) entries.push(entry);
    } catch (error) {
      continue;
    }
  }
  return entries;
}

function removeStaleStateFiles() {
  const oldestAllowed = Date.now() - STATE_FILE_MAX_AGE_MS;

  for (const fileName of fs.readdirSync(stateDirectory())) {
    const stateFile = path.join(stateDirectory(), fileName);
    if (fileName.endsWith('.jsonl') && fs.statSync(stateFile).mtimeMs < oldestAllowed) fs.unlinkSync(stateFile);
  }
}

function linesByFile(writes: WriteEntry[]): [string, number][] {
  const lineCounts = new Map<string, number>();
  for (const { file, lines } of writes) lineCounts.set(file, (lineCounts.get(file) || 0) + lines);
  return [...lineCounts.entries()].sort((first, second) => second[1] - first[1]);
}

/** The path relative to the working directory when the file is inside it, else the path as written. */
function displayPathOf(file: string, workingDirectory?: string): string {
  if (!workingDirectory) return file;

  const relativePath = path.relative(workingDirectory, file);
  const isInsideWorkingDirectory = relativePath !== '' && !relativePath.startsWith('..') && !path.isAbsolute(relativePath);
  return isInsideWorkingDirectory ? relativePath : file;
}

function checklistFor(writes: WriteEntry[], workingDirectory?: string): string {
  const fileLineCounts = linesByFile(writes);
  const totalLines = fileLineCounts.reduce((sum, [, lines]) => sum + lines, 0);
  const listedFiles = fileLineCounts.slice(0, MAX_FILES_LISTED).map(([file, lines]) => `  ${displayPathOf(file, workingDirectory)} (${lines})`);
  const unlistedCount = fileLineCounts.length - listedFiles.length;
  if (unlistedCount > 0) listedFiles.push(`  and ${unlistedCount} more`);

  return [
    `clean-code scan before you stop: ${totalLines} new lines in ${fileLineCounts.length} files this turn.`,
    ...listedFiles,
    `Run: node "${guardScriptPath}" --scan ${fileLineCounts.map(([file]) => `"${file}"`).join(' ')}`,
    'Fix the lines the scan names. A size hit on a file or function you did not make grow goes to the project\'s open-work doc instead of being split now.',
    'Then end with your complete report to the caller, because only your last message reaches it. This scan is requested once per turn.',
  ].join('\n');
}

function reviewBeforeStop(input: string): void {
  if ((process.env.CLEAN_CODE_GUARD || '').toLowerCase() === 'off') return;

  const payload: HookPayload = JSON.parse(input.replace(/^﻿/, ''));
  if (!payload.session_id) return;

  const stateFile = stateFileFor(payload.session_id, payload.agent_id);
  if (!fs.existsSync(stateFile)) return;

  // A session file from before the per-scope split holds every scope's entries, some without an agent field.
  const scope = payload.agent_id || null;
  const entries = readEntries(stateFile).filter(entry => entry.agent === scope);
  const isReviewRequested = entries.some(entry => entry.event === 'reviewRequested');
  const pendingWrites = entries.filter((entry): entry is WriteEntry => Boolean(entry.lines));
  const pendingLineCount = pendingWrites.reduce((sum, entry) => sum + entry.lines, 0);

  if (isReviewRequested || pendingLineCount < reviewLineThreshold() || payload.stop_hook_active) {
    fs.unlinkSync(stateFile);
    removeStaleStateFiles();
    return;
  }

  const isAskingTheUser = typeof payload.last_assistant_message === 'string' && payload.last_assistant_message.trim().endsWith('?');
  if (isAskingTheUser) return;

  fs.appendFileSync(stateFile, JSON.stringify({ t: Date.now(), agent: scope, event: 'reviewRequested' }) + '\n');
  process.stdout.write(JSON.stringify({ decision: 'block', reason: checklistFor(pendingWrites, payload.cwd) }));
}

if (import.meta.main) {
  let input = '';
  process.stdin.on('data', chunk => { input += chunk; });
  process.stdin.on('end', () => {
    try { reviewBeforeStop(input); } catch (error) { /* never block stopping on a review bug */ }
    process.exit(0);
  });
}
