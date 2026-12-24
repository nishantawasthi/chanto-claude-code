const MAX_PARAGRAPH_SENTENCES = 3;

const CODE_FENCE = /^\s*(?<fence>`{3,}|~{3,})/;
const HEADING_TABLE_QUOTE_OR_HTML = /^\s*(?:#{1,6}\s|[|><])/;
const TABLE_DELIMITER_ROW = /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)+\|?\s*$/;
const INDENTED_CODE = /^(?: {4}|\t)/;
const LIST_MARKER = /^\s*(?:[-*+]|\d+[.)])\s+/;
const FRONT_MATTER = /^---\n[\w-]+:.*?\n---(?=\n|$)/s;
const CODE_SPAN = /(?<ticks>`+).+?\k<ticks>/gs;
const LINK_TARGET = /\]\([^)]*\)/g;
const EMPHASIS_MARKS = /\*+/g;
const ABBREVIATION_STOP = /\b([Ee]\.g|[Ii]\.e|[Cc]f|vs|Dr|Mrs?|Ms|Prof)\./g;
const LETTER = /\p{L}/u;

const sentenceSegmenter = new Intl.Segmenter('en', { granularity: 'sentence' });

type Paragraph = { lineNumber: number; text: string };

export type LongParagraph = Paragraph & { sentenceCount: number };

type OpenBlocks = { fence: string | undefined; paragraph: Paragraph | undefined; isInList: boolean; isInTable: boolean };

function blankFrontMatter(markdown: string): string {
  return markdown.replace(FRONT_MATTER, frontMatter => frontMatter.replace(/[^\n]/g, ''));
}

/** A list item counts as a paragraph of its own; front matter, code, tables, quotes, headings and HTML lines are none. */
function paragraphsOf(markdown: string): Paragraph[] {
  const paragraphs: Paragraph[] = [];
  const open: OpenBlocks = { fence: undefined, paragraph: undefined, isInList: false, isInTable: false };

  for (const [index, line] of blankFrontMatter(markdown).split('\n').entries()) {
    const isProse = isProseLine(line, open);
    if (!isProse || LIST_MARKER.test(line)) open.paragraph = undefined;

    if (isProse && open.paragraph === undefined) {
      open.paragraph = { lineNumber: index + 1, text: line };
      paragraphs.push(open.paragraph);
    } else if (open.paragraph !== undefined) {
      open.paragraph.text += `\n${line}`;
    }
  }

  return paragraphs;
}

function isProseLine(line: string, open: OpenBlocks): boolean {
  const fence = CODE_FENCE.exec(line)?.groups?.fence;

  if (open.fence !== undefined) {
    const isClosingFence = fence?.startsWith(open.fence) && line.trim() === fence;
    if (isClosingFence) open.fence = undefined;

    return false;
  }

  open.fence = fence;
  if (line.trim() === '') open.isInTable = false;
  if (fence !== undefined || line.trim() === '') return false;

  const isIndentedCode = INDENTED_CODE.test(line) && !open.isInList && open.paragraph === undefined;
  if (isIndentedCode) return false;

  open.isInList = LIST_MARKER.test(line) || (open.isInList && /^\s/.test(line));
  open.isInTable ||= TABLE_DELIMITER_ROW.test(line);

  return !open.isInTable && !HEADING_TABLE_QUOTE_OR_HTML.test(line);
}

function proseOf({ text }: Paragraph): string {
  return text.replace(LIST_MARKER, '').replace(/\s+/g, ' ').trim();
}

function countSentences(prose: string): number {
  const plainProse = prose
    .replace(CODE_SPAN, 'code')
    .replace(LINK_TARGET, ']')
    .replace(EMPHASIS_MARKS, '')
    .replace(ABBREVIATION_STOP, '$1');

  return [...sentenceSegmenter.segment(plainProse)].filter(({ segment }) => LETTER.test(segment)).length;
}

export function longParagraphsIn(markdown: string): LongParagraph[] {
  return paragraphsOf(markdown)
    .map(paragraph => ({ ...paragraph, sentenceCount: countSentences(proseOf(paragraph)) }))
    .filter(({ sentenceCount }) => sentenceCount > MAX_PARAGRAPH_SENTENCES);
}

/** Leaves out the paragraphs the previous text already had, so an old doc is never sent back for its old text. */
export function longParagraphsAdded(markdown: string, previousMarkdown: string): LongParagraph[] {
  const previousProse = new Set(paragraphsOf(previousMarkdown).map(proseOf));

  return longParagraphsIn(markdown).filter(paragraph => !previousProse.has(proseOf(paragraph)));
}

/** The reason to shorten the paragraphs, or null when there are none. */
export function longParagraphsReason(filePath: string, paragraphs: LongParagraph[]): string | null {
  if (paragraphs.length === 0) return null;

  const places = paragraphs.map(({ lineNumber, sentenceCount }) => `line ${lineNumber} (${sentenceCount} sentences)`).join(', ');

  return `${filePath} has a paragraph or list item past ${MAX_PARAGRAPH_SENTENCES} sentences at ${places} (project-docs skill, "The shape of every file"). ` +
    'Split each into shorter paragraphs or a list, or cut words, and check that every fact survives. ' +
    'Text quoted word for word goes in a blockquote, which this check skips.';
}
