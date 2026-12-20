const OUTLINE_TITLE = '\nOutline of the cut part (line: text):';
const JSON_KEYS_TITLE = '\nJSON keys of the whole text (characters):';
const ENTRY_MAX_CHARS = 120;
// Only the start of a line is searched, so one huge minified line cannot stall the hook.
const SCANNED_LINE_CHARS = 400;
const LONG_LINE_CHARS = 1000;

type OutlinePattern = { pattern: RegExp, rank: number };

// A lower rank is kept first when the outline runs out of room.
const OUTLINE_PATTERNS: OutlinePattern[] = [
  { pattern: /\b(?:error|errors|exception|failed|failure|fatal|panic|traceback)\b/i, rank: 0 },
  { pattern: /\b\d+ (?:passed|failed|passing|failing|skipped|pending|tests?)\b|^#\s*(?:tests|suites|pass|fail)\s+\d+|^\s*Tests?:\s/i, rank: 0 },
  { pattern: /^#{1,6}\s+\S/, rank: 1 },
  // Code Mode shows each key of a returned object alone on its line, such as "sizes:".
  { pattern: /^[A-Za-z_$][\w$]*:$/, rank: 1 },
  { pattern: /(?:^|[\s'"`(=:])(?:[\w.@~-]+[\\/])+[\w.-]+\.[A-Za-z0-9]{1,10}\b/, rank: 2 },
];
const LONG_LINE_RANK = 1;

type OutlineEntry = { lineNumber: number, rank: number, text: string };

export type OutlineRequest = {
  cutText: string,
  fieldText: string,
  fieldFirstLineNumber: number,
  firstLineNumber: number,
  limitChars: number,
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function rankOf(line: string, lineStart: string): number | undefined {
  const matched = OUTLINE_PATTERNS.find(({ pattern }) => pattern.test(lineStart));
  if (matched) return matched.rank;

  return line.length > LONG_LINE_CHARS ? LONG_LINE_RANK : undefined;
}

function entryOf(line: string, lineNumber: number, wholeLineChars: number): OutlineEntry | undefined {
  const lineStart = line.slice(0, SCANNED_LINE_CHARS);
  const rank = rankOf(line, lineStart);
  if (rank === undefined) return undefined;

  const sizeNote = line.length > LONG_LINE_CHARS ? ` ... (${wholeLineChars} characters)` : '';
  return { lineNumber, rank, text: `\n${lineNumber}: ${lineStart.trim().slice(0, ENTRY_MAX_CHARS - sizeNote.length)}${sizeNote}` };
}

function entriesThatFit(entries: OutlineEntry[], roomChars: number): OutlineEntry[] {
  const keptEntries: OutlineEntry[] = [];
  let usedChars = 0;

  for (const entry of [...entries].sort((first, second) => first.rank - second.rank || first.lineNumber - second.lineNumber)) {
    if (usedChars + entry.text.length > roomChars) continue;
    keptEntries.push(entry);
    usedChars += entry.text.length;
  }

  return keptEntries.sort((first, second) => first.lineNumber - second.lineNumber);
}

function topLevelFieldsOf(fieldText: string): Record<string, unknown> | undefined {
  if (!fieldText.trimStart().startsWith('{')) return undefined;

  try {
    const parsed: unknown = JSON.parse(fieldText);
    return isRecord(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

function jsonKeysLineOf(fieldText: string, roomChars: number): string {
  const topLevelFields = topLevelFieldsOf(fieldText);
  if (!topLevelFields) return '';

  let keysLine = JSON_KEYS_TITLE;
  for (const [key, fieldContent] of Object.entries(topLevelFields)) {
    const keyText = `${keysLine === JSON_KEYS_TITLE ? ' ' : ', '}${key} (${JSON.stringify(fieldContent)?.length ?? 0})`;
    if (keysLine.length + keyText.length > roomChars) break;
    keysLine += keyText;
  }

  return keysLine === JSON_KEYS_TITLE ? '' : keysLine;
}

/** Lists the JSON keys of the whole field, then the headings, paths, errors, test totals and long lines of the cut text, in at most limitChars. */
export function outlineOf({ cutText, fieldText, fieldFirstLineNumber, firstLineNumber, limitChars }: OutlineRequest): string {
  const fieldLines = fieldText.split('\n');
  const keysLine = jsonKeysLineOf(fieldText, limitChars - OUTLINE_TITLE.length);
  const entries = cutText.split('\n').flatMap((line, index) => {
    const lineNumber = firstLineNumber + index;
    return entryOf(line, lineNumber, fieldLines[lineNumber - fieldFirstLineNumber]?.length ?? line.length) ?? [];
  });
  const keptEntries = entriesThatFit(entries, limitChars - OUTLINE_TITLE.length - keysLine.length);
  if (keptEntries.length === 0) return keysLine;

  return OUTLINE_TITLE + keysLine + keptEntries.map(entry => entry.text).join('');
}
