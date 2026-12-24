import fs from 'node:fs';

import { isProjectDocOrReadme, markdownFilesIn } from '../checks/doc-files.ts';
import { oversizeReason } from '../checks/doc-size.ts';
import { longParagraphsIn, longParagraphsReason, longParagraphsWritten, type WrittenPassage } from '../checks/long-paragraphs.ts';

type TextEdit = { old_string?: string; new_string?: string };
type WriteInput = TextEdit & { file_path?: string; content?: string; edits?: TextEdit[] };

function readWriteInput(): WriteInput {
  const stdinText = fs.readFileSync(0, 'utf8');
  const payload = stdinText.trim() ? JSON.parse(stdinText) as { tool_input?: WriteInput } : {}; // Claude Code sends the hook payload as JSON on stdin.

  return payload.tool_input ?? {};
}

function withUnixLineEnds(text: string): string {
  return text.replaceAll('\r\n', '\n');
}

function readDoc(filePath: string): string {
  return withUnixLineEnds(fs.readFileSync(filePath, 'utf8'));
}

function writtenPassagesOf({ content, edits, old_string, new_string }: WriteInput): WrittenPassage[] {
  const textEdits = edits ?? [{ old_string, new_string: content ?? new_string }];

  return textEdits.map(textEdit => ({
    text: withUnixLineEnds(textEdit.new_string ?? ''),
    replacedText: withUnixLineEnds(textEdit.old_string ?? ''),
  }));
}

function writtenParagraphsReason(filePath: string, writeInput: WriteInput): string | null {
  if (!isProjectDocOrReadme(filePath) || !fs.existsSync(filePath)) return null;

  return longParagraphsReason(filePath, longParagraphsWritten(readDoc(filePath), writtenPassagesOf(writeInput)));
}

function blockWriteThatBreaksDocRules(): void {
  const writeInput = readWriteInput();
  const { file_path: filePath } = writeInput;
  if (!filePath) return;

  const reasons = [oversizeReason(filePath), writtenParagraphsReason(filePath, writeInput)].filter(reason => reason !== null);
  if (reasons.length > 0) process.stdout.write(JSON.stringify({ decision: 'block', reason: reasons.join('\n') }));
}

function scanDocs(paths: string[]): void {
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
