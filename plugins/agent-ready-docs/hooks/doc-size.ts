import fs from 'node:fs';
import { oversizeReason, oversizedDocsIn } from '../checks/doc-size.ts';

type HookPayload = { tool_input?: { file_path?: string } };

function readHookPayload(): HookPayload {
  const stdinText = fs.readFileSync(0, 'utf8');
  return stdinText.trim() ? JSON.parse(stdinText) as HookPayload : {}; // Claude Code sends the hook payload as JSON on stdin.
}

function blockOversizedWrite(): void {
  const filePath = readHookPayload().tool_input?.file_path;
  const reason = filePath ? oversizeReason(filePath) : null;
  if (reason) process.stdout.write(JSON.stringify({ decision: 'block', reason }));
}

function scanFolder(folder: string): void {
  const reasons = oversizedDocsIn(folder);
  for (const reason of reasons) console.log(reason);
  process.exitCode = reasons.length ? 1 : 0;
}

const [mode, folder] = process.argv.slice(2);
if (mode === '--scan') scanFolder(folder ?? 'docs');
else blockOversizedWrite();
