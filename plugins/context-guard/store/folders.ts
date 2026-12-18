import path from 'node:path';

const CLAUDE_FOLDER_NAME = '.claude';
const GUARD_FOLDER_NAME = 'context-guard';
const RESULTS_FOLDER_NAME = 'results';

export type FolderEnvironment = { CLAUDE_PLUGIN_DATA?: string, CLAUDE_CONFIG_DIR?: string, HOME?: string, USERPROFILE?: string };

export type GuardFolders = { dataFolder: string, resultsFolder: string, totalsFolder: string };

function isSet(value: string | undefined): value is string {
  return value !== undefined && value !== '';
}

// The session board reads the totals from the config folder, found the same way session-progress finds it.
function totalsFolderOf({ CLAUDE_CONFIG_DIR, HOME, USERPROFILE }: FolderEnvironment): string {
  if (isSet(CLAUDE_CONFIG_DIR)) return path.join(CLAUDE_CONFIG_DIR, GUARD_FOLDER_NAME);
  if (isSet(USERPROFILE)) return path.join(USERPROFILE, CLAUDE_FOLDER_NAME, GUARD_FOLDER_NAME);
  if (isSet(HOME)) return path.join(HOME, CLAUDE_FOLDER_NAME, GUARD_FOLDER_NAME);

  throw new Error('Set CLAUDE_CONFIG_DIR, USERPROFILE or HOME to find the session totals folder.');
}

export function guardFoldersOf(environment: FolderEnvironment): GuardFolders {
  const dataFolder = environment.CLAUDE_PLUGIN_DATA;
  if (!isSet(dataFolder)) throw new Error('CLAUDE_PLUGIN_DATA is not set.');

  return { dataFolder, resultsFolder: path.join(dataFolder, RESULTS_FOLDER_NAME), totalsFolder: totalsFolderOf(environment) };
}
