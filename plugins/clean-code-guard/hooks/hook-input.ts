import fs from 'fs';
import path from 'path';
import { commentMarkerFor, isPythonFile } from '../checks/source-text.ts';
import type { CommentMarker, ParsedMarker } from '../checks/source-text.ts';

type HookPayload = {
  session_id?: string,
  agent_id?: string,
  agent_type?: string,
  hook_event_name?: string,
  command_name?: string,
  tool_name?: string,
  tool_input?: ToolInput & { skill?: string },
  source?: string,
  cwd?: string,
  stop_hook_active?: boolean,
  last_assistant_message?: string,
};

type TextEdit = { old_string?: string, new_string?: string, replace_all?: boolean };
type SourceFile = { content: string, skipReason: string | null };

type ToolInput = TextEdit & {
  file_path?: string,
  notebook_path?: string,
  path?: string,
  content?: string,
  edits?: TextEdit[],
  edit_mode?: string,
  mode?: string,
  new_source?: string,
  source?: string,
};

const NAME_CHECKED_EXTENSIONS = new Set(['.js', '.jsx', '.mjs', '.cjs', '.ts', '.tsx', '.mts', '.cts',
  '.vue', '.svelte', '.astro', '.py', '.pyi']);

const MAX_CHECKED_BYTES = 1024 * 1024;

function checksWalls(filePath: string, marker: CommentMarker): marker is ParsedMarker {
  if (marker === '//') return true;
  return marker === '#' && isPythonFile(filePath);
}

function checksNames(filePath: string): boolean {
  return commentMarkerFor(filePath) !== null && NAME_CHECKED_EXTENSIONS.has(path.extname(filePath).toLowerCase());
}

function editedPathOf(toolInput: ToolInput): string {
  return toolInput.file_path || toolInput.notebook_path || toolInput.path || '';
}

function newContentOf(toolName: string, toolInput: ToolInput): string[] {
  if (toolName === 'Write') return [toolInput.content || ''];
  if (toolName === 'Edit') return [toolInput.new_string || ''];
  if (toolName === 'MultiEdit') return (toolInput.edits || []).map(edit => edit.new_string || '');
  if (toolName === 'NotebookEdit') return toolInput.edit_mode === 'delete' || toolInput.mode === 'delete' ? [] : [toolInput.new_source || toolInput.source || ''];
  return [];
}

function readSourceFile(filePath: string): SourceFile {
  try {
    if (fs.statSync(filePath).size > MAX_CHECKED_BYTES) return { content: '', skipReason: `the file is over ${MAX_CHECKED_BYTES} bytes` };
    return { content: fs.readFileSync(filePath, 'utf8'), skipReason: null };
  } catch (error) {
    return { content: '', skipReason: error instanceof Error ? error.message : String(error) };
  }
}

/** A file that does not exist yet reads as empty; any other file that cannot be read gives its skip reason. */
function readExisting(filePath: string): SourceFile {
  return fs.existsSync(filePath) ? readSourceFile(filePath) : { content: '', skipReason: null };
}

export type { TextEdit, ToolInput, HookPayload };

export { checksWalls, checksNames, editedPathOf, newContentOf, readExisting, readSourceFile };
