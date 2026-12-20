import fs from 'node:fs';
import { WHOLE_READ_NOTE, readsWholeFile } from '../notes/whole-file-read.ts';
import { appendCapEntry, appendFailure } from '../store/caps-log.ts';
import type { LoggedIds } from '../store/caps-log.ts';
import { guardFoldersOf } from '../store/folders.ts';
import { agentScriptOf, loggedIdsOf } from './hook-input.ts';

function noteWholeFileRead(hookPayload: unknown, environment: NodeJS.ProcessEnv, now: Date): void {
  const script = agentScriptOf(hookPayload);
  if (!script || !readsWholeFile(script.scriptCode)) return;

  process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', additionalContext: WHOLE_READ_NOTE } }));
  appendCapEntry(guardFoldersOf(environment).dataFolder, {
    time: now.toISOString(), sessionId: script.sessionId, toolUseId: script.toolUseId, scope: 'agent', kind: 'note', charactersBefore: 0, charactersAfter: 0,
  });
}

// Fails open: any error leaves the script to run without the note.
function main(): void {
  const now = new Date();
  let loggedIds: LoggedIds = {};

  try {
    const hookPayload: unknown = JSON.parse(fs.readFileSync(0, 'utf8'));
    loggedIds = loggedIdsOf(hookPayload);
    noteWholeFileRead(hookPayload, process.env, now);
  } catch (error) {
    appendFailure(process.env.CLAUDE_PLUGIN_DATA, loggedIds, error, now);
  }
}

main();
