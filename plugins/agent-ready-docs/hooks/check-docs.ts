import fs from 'node:fs';

import { isProjectDocOrReadme, markdownFilesIn } from '../checks/doc-files.ts';
import { oversizeReason } from '../checks/doc-size.ts';
import { longParagraphsAdded, longParagraphsIn, longParagraphsReason } from '../checks/long-paragraphs.ts';

type HookPayload = { tool_input?: { file_path?: string }; tool_response?: { originalFile?: string | null } };

function readHookPayload(): HookPayload {
  const stdinText = fs.readFileSync(0, 'utf8');

  return stdinText.trim() ? JSON.parse(stdinText) as HookPayload : {}; // Claude Code sends the hook payload as JSON on stdin.
}

function withUnixLineEnds(text: string): string {
  return text.replaceAll('\r\n', '\n');
}

function readDoc(filePath: string): string {
  return withUnixLineEnds(fs.readFileSync(filePath, 'utf8'));
}

/** The original file is null for a new file; when Claude Code sends none at all, only a scan can name the paragraphs. */
function addedParagraphsReason(filePath: string, originalFile: string | null | undefined): string | null {
  if (originalFile === undefined || !isProjectDocOrReadme(filePath) || !fs.existsSync(filePath)) return null;

  return longParagraphsReason(filePath, longParagraphsAdded(readDoc(filePath), withUnixLineEnds(originalFile ?? '')));
}

function blockWriteThatBreaksDocRules(): void {
  const { tool_input: toolInput, tool_response: toolResponse } = readHookPayload();
  const filePath = toolInput?.file_path;
  if (!filePath) return;

  const reasons = [oversizeReason(filePath), addedParagraphsReason(filePath, toolResponse?.originalFile)].filter(reason => reason !== null);
  if (reasons.length > 0) process.stdout.write(JSON.stringify({ decision: 'block', reason: reasons.join('\n') }));
}

function scanDocs(paths: string[]): void {
  const missingPath = paths.find(scannedPath => !fs.existsSync(scannedPath));
  if (missingPath !== undefined) {
    console.error(`Nothing to scan: ${missingPath} does not exist in ${process.cwd()}.`);
    process.exitCode = 1;
    return;
  }

  const reasons = markdownFilesIn(paths)
    .filter(isProjectDocOrReadme)
    .flatMap(filePath => [oversizeReason(filePath), longParagraphsReason(filePath, longParagraphsIn(readDoc(filePath)))])
    .filter(reason => reason !== null);

  for (const reason of reasons) console.log(reason);
  process.exitCode = reasons.length ? 1 : 0;
}

const [mode, ...paths] = process.argv.slice(2);
if (mode === '--scan') scanDocs(paths.length > 0 ? paths : ['docs']);
else blockWriteThatBreaksDocRules();
