const OUTLINE_TITLE = '\nOutline of the cut part (line: text):';
const ENTRY_MAX_CHARS = 120;
// Only the start of a line is searched, so one huge minified line cannot stall the hook.
const SCANNED_LINE_CHARS = 400;

type OutlinePattern = { pattern: RegExp, rank: number };

// A lower rank is kept first when the outline runs out of room.
const OUTLINE_PATTERNS: OutlinePattern[] = [
  { pattern: /\b(?:error|errors|exception|failed|failure|fatal|panic|traceback)\b/i, rank: 0 },
  { pattern: /\b\d+ (?:passed|failed|passing|failing|skipped|pending|tests?)\b|^#\s*(?:tests|suites|pass|fail)\s+\d+|^\s*Tests?:\s/i, rank: 0 },
  { pattern: /^#{1,6}\s+\S/, rank: 1 },
  { pattern: /(?:^|[\s'"`(=:])(?:[\w.@~-]+[\\/])+[\w.-]+\.[A-Za-z0-9]{1,10}\b/, rank: 2 },
];

type OutlineEntry = { lineNumber: number, rank: number, text: string };

function entryOf(line: string, lineNumber: number): OutlineEntry | undefined {
  const lineStart = line.slice(0, SCANNED_LINE_CHARS);
  const matched = OUTLINE_PATTERNS.find(({ pattern }) => pattern.test(lineStart));
  if (!matched) return undefined;

  return { lineNumber, rank: matched.rank, text: `\n${lineNumber}: ${lineStart.trim().slice(0, ENTRY_MAX_CHARS)}` };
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

/** Lists the headings, file paths, errors and test totals of the cut text, numbered from firstLineNumber, in at most limitChars. */
export function outlineOf(cutText: string, firstLineNumber: number, limitChars: number): string {
  const entries = cutText.split('\n').flatMap((line, index) => entryOf(line, firstLineNumber + index) ?? []);
  const keptEntries = entriesThatFit(entries, limitChars - OUTLINE_TITLE.length);
  if (keptEntries.length === 0) return '';

  return OUTLINE_TITLE + keptEntries.map(entry => entry.text).join('');
}
