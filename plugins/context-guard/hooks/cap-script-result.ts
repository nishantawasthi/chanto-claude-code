import fs from 'node:fs';
import { SAVED_SECTION_PREFIX, capTextFields } from '../cut/cap-fields.ts';
import type { CapLimits, CappedResult } from '../cut/cap-fields.ts';
import { textFieldsOf, totalLengthOf } from '../cut/text-fields.ts';
import type { ScriptOutcome, TextField } from '../cut/text-fields.ts';
import { WHOLE_READ_NOTE, readsWholeFile } from '../notes/whole-file-read.ts';
import { pruneCapsLog, readCapEntries } from '../store/caps-entries.ts';
import { appendCapEntry, appendFailure } from '../store/caps-log.ts';
import type { CapEntry, CapKind, LoggedIds } from '../store/caps-log.ts';
import { guardFoldersOf } from '../store/folders.ts';
import type { GuardFolders } from '../store/folders.ts';
import { pruneOldSessions, saveResult, savedResultPath } from '../store/saved-results.ts';
import { pruneOldTotals, writeSessionTotals } from '../store/session-totals.ts';
import { loggedIdsOf, scriptHookInputOf } from './hook-input.ts';
import type { ScriptHookInput } from './hook-input.ts';
import { readSettings } from './settings.ts';
import type { GuardSettings } from './settings.ts';

const ESCAPE_WORD = 'context-guard:whole';

type ScriptVerdict =
  | { kind: 'pass' }
  | { kind: 'read-back' | 'whole', characters: number }
  | { kind: 'cap', cappedResult: CappedResult, savedFilePath: string, hasWholeReadNote: boolean };

function readsSavedResults(scriptCode: string, resultsFolder: string): boolean {
  const spellings = [resultsFolder, resultsFolder.replaceAll('\\', '/'), JSON.stringify(resultsFolder).slice(1, -1)];
  return spellings.some(spelling => scriptCode.includes(spelling));
}

// Code Mode variables persist, so a later script can read a saved file through a variable that holds no path in its own code.
function holdsSavedResult(fields: TextField[]): boolean {
  return fields.some(field => field.text.startsWith(SAVED_SECTION_PREFIX));
}

function capLimitsOf(script: ScriptHookInput, settings: GuardSettings): CapLimits {
  const capChars = script.scope === 'agent' ? settings.agentCapChars : settings.capChars;
  return { capChars, minimumSavingChars: settings.minimumSavingChars };
}

// The note ends the last cut field, on a line of its own.
function withWholeReadNote(cappedResult: CappedResult): CappedResult {
  const cutEntries = Object.entries(cappedResult.cappedTexts);
  const [lastFieldName, lastFieldText] = cutEntries[cutEntries.length - 1];
  const noteText = `${lastFieldText.endsWith('\n') ? '' : '\n'}${WHOLE_READ_NOTE}`;

  return {
    ...cappedResult,
    cappedTexts: { ...cappedResult.cappedTexts, [lastFieldName]: lastFieldText + noteText },
    charactersAfter: cappedResult.charactersAfter + noteText.length,
  };
}

function judgeScript(script: ScriptHookInput, settings: GuardSettings, folders: GuardFolders): ScriptVerdict {
  const fields = textFieldsOf(script.scriptOutcome);
  if (readsSavedResults(script.scriptCode, folders.resultsFolder) || holdsSavedResult(fields)) return { kind: 'read-back', characters: totalLengthOf(fields) };
  if (script.scriptCode.includes(ESCAPE_WORD)) return { kind: 'whole', characters: totalLengthOf(fields) };

  const savedFilePath = savedResultPath(folders.resultsFolder, script.sessionId, script.toolUseId);
  const cappedResult = capTextFields(fields, capLimitsOf(script, settings), savedFilePath);
  if (!cappedResult) return { kind: 'pass' };

  const hasWholeReadNote = script.scope === 'agent' && readsWholeFile(script.scriptCode);
  return { kind: 'cap', cappedResult: hasWholeReadNote ? withWholeReadNote(cappedResult) : cappedResult, savedFilePath, hasWholeReadNote };
}

// uncutOutputNote points to Code Mode's own copy of the result, which holds only part of it.
function updatedToolOutputOf(scriptOutcome: ScriptOutcome, cappedResult: CappedResult): string {
  const { uncutOutputNote: _codeModeNote, ...keptFields } = scriptOutcome;
  const updatedToolOutput = { ...keptFields, ...cappedResult.cappedTexts };

  return JSON.stringify({ hookSpecificOutput: { hookEventName: 'PostToolUse', updatedToolOutput } });
}

function capEntryOf(script: ScriptHookInput, verdict: Exclude<ScriptVerdict, { kind: 'pass' }>, now: Date): CapEntry {
  const kind: CapKind = verdict.kind;
  const [charactersBefore, charactersAfter] = verdict.kind === 'cap'
    ? [verdict.cappedResult.charactersBefore, verdict.cappedResult.charactersAfter]
    : [verdict.characters, verdict.characters];

  return { time: now.toISOString(), sessionId: script.sessionId, toolUseId: script.toolUseId, scope: script.scope, kind, charactersBefore, charactersAfter };
}

function wholeReadNoteEntryOf(script: ScriptHookInput, now: Date): CapEntry {
  return { time: now.toISOString(), sessionId: script.sessionId, toolUseId: script.toolUseId, scope: script.scope, kind: 'note', charactersBefore: 0, charactersAfter: 0 };
}

function attempt(prune: () => unknown[] | void): unknown[] {
  try {
    return prune() ?? [];
  } catch (error) {
    return [error];
  }
}

// Pruning runs after the cap is logged and counted, and a failure in one prune or on one file leaves the others to run.
function pruneOldFiles(script: ScriptHookInput, folders: GuardFolders, settings: GuardSettings, now: Date): unknown[] {
  const prunes = [
    () => pruneOldSessions(folders.resultsFolder, script.sessionId, settings.daysKept, now.getTime()),
    () => pruneOldTotals(folders.totalsFolder, script.sessionId, settings.daysKept, now.getTime()),
    () => pruneCapsLog(folders.dataFolder, now.getTime()),
  ];

  return prunes.flatMap(attempt);
}

function logPruneFailures(failures: unknown[], dataFolder: string, { sessionId, toolUseId }: ScriptHookInput, now: Date): void {
  for (const failure of failures) appendFailure(dataFolder, { sessionId, toolUseId }, failure, now);
}

function guardScriptResult(hookPayload: unknown, environment: NodeJS.ProcessEnv, now: Date): void {
  const script = scriptHookInputOf(hookPayload);
  if (!script) return;

  const folders = guardFoldersOf(environment);
  const settings = readSettings(environment);
  const verdict = judgeScript(script, settings, folders);
  if (verdict.kind === 'pass') return;

  if (verdict.kind === 'cap') {
    saveResult(verdict.savedFilePath, verdict.cappedResult.savedFileText);
    process.stdout.write(updatedToolOutputOf(script.scriptOutcome, verdict.cappedResult));
  }

  appendCapEntry(folders.dataFolder, capEntryOf(script, verdict, now));
  if (verdict.kind === 'cap' && verdict.hasWholeReadNote) appendCapEntry(folders.dataFolder, wholeReadNoteEntryOf(script, now));
  writeSessionTotals(folders.totalsFolder, script.sessionId, readCapEntries(folders.dataFolder));

  if (verdict.kind === 'cap') logPruneFailures(pruneOldFiles(script, folders, settings, now), folders.dataFolder, script, now);
}

// Fails open: the capped output is written only after the whole result is saved, and any error leaves the result as it was.
function main(): void {
  const now = new Date();
  let loggedIds: LoggedIds = {};

  try {
    const hookPayload: unknown = JSON.parse(fs.readFileSync(0, 'utf8'));
    loggedIds = loggedIdsOf(hookPayload);
    guardScriptResult(hookPayload, process.env, now);
  } catch (error) {
    appendFailure(process.env.CLAUDE_PLUGIN_DATA, loggedIds, error, now);
  }
}

main();
