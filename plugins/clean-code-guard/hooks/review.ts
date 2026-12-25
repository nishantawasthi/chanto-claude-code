#!/usr/bin/env node
import fs from 'fs';
import path from 'path';
import { stateDirectory, stateFileFor } from './track.ts';
import type { HookPayload } from './hook-input.ts';

type StateEntry = { t: number, agent: string | null, event?: string, file?: string, lines?: number };
type WriteEntry = StateEntry & { file: string, lines: number };
type ReviewThreshold = { lineCount: number, rejectedSetting?: string };

const DEFAULT_REVIEW_LINE_THRESHOLD = 40;
const SUBAGENT_CLOSING = 'Then end with your complete report to the caller, because only your last message reaches it.';
const MAIN_SESSION_CLOSING = 'The user already has your reply above, so do not repeat it. End with one or two lines: what the scan made you change, or that it changed nothing.';
const ENTRY_MAX_AGE_MS = 2 * 60 * 60 * 1000;
const STATE_FILE_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const MAX_FILES_LISTED = 6;
const guardScriptPath = path.join(import.meta.dirname, 'guard.ts');

function reviewThreshold(): ReviewThreshold {
  const setting = process.env.CLEAN_CODE_REVIEW_LINES;
  if (!setting) return { lineCount: DEFAULT_REVIEW_LINE_THRESHOLD };

  const lineCount = Number(setting);
  if (Number.isInteger(lineCount) && lineCount > 0) return { lineCount };

  return {
    lineCount: DEFAULT_REVIEW_LINE_THRESHOLD,
    rejectedSetting: `clean-code-guard uses ${DEFAULT_REVIEW_LINE_THRESHOLD} lines, because CLEAN_CODE_REVIEW_LINES is not a whole number above 0: ${setting}`,
  };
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

function checklistFor(writes: WriteEntry[], { cwd: workingDirectory, agent_id: agentId }: HookPayload): string {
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
    agentId ? SUBAGENT_CLOSING : MAIN_SESSION_CLOSING,
    'This scan is requested once per turn.',
  ].join('\n');
}

function reviewBeforeStop(input: string): void {
  if ((process.env.CLEAN_CODE_GUARD || '').toLowerCase() === 'off') return;

  const payload: HookPayload = JSON.parse(input.replace(/^﻿/, ''));
  if (!payload.session_id) return;

  // Per scope, because the lead often stops while a background subagent still writes; its lines never count for the lead.
  const stateFile = stateFileFor(payload.session_id, payload.agent_id);
  if (!fs.existsSync(stateFile)) return;

  // A session file from before the per-scope split holds every scope's entries, some without an agent field.
  const scope = payload.agent_id || null;
  const entries = readEntries(stateFile).filter(entry => entry.agent === scope);
  const isReviewRequested = entries.some(entry => entry.event === 'reviewRequested');
  const pendingWrites = entries.filter((entry): entry is WriteEntry => Boolean(entry.lines));
  const pendingLineCount = pendingWrites.reduce((sum, entry) => sum + entry.lines, 0);

  const { lineCount: requiredLineCount, rejectedSetting } = reviewThreshold();
  if (isReviewRequested || pendingLineCount < requiredLineCount || payload.stop_hook_active) {
    fs.unlinkSync(stateFile);
    removeStaleStateFiles();
    if (rejectedSetting && !isReviewRequested) process.stdout.write(JSON.stringify({ systemMessage: rejectedSetting }));
    return;
  }

  const isAskingTheUser = typeof payload.last_assistant_message === 'string' && payload.last_assistant_message.trim().endsWith('?');
  if (isAskingTheUser) return;

  fs.appendFileSync(stateFile, JSON.stringify({ t: Date.now(), agent: scope, event: 'reviewRequested' }) + '\n');
  process.stdout.write(JSON.stringify({ decision: 'block', reason: checklistFor(pendingWrites, payload), systemMessage: rejectedSetting }));
}

if (import.meta.main) {
  let input = '';
  process.stdin.on('data', chunk => { input += chunk; });
  process.stdin.on('end', () => {
    try { reviewBeforeStop(input); } catch (error) { /* never block stopping on a review bug */ }
    process.exit(0);
  });
}
