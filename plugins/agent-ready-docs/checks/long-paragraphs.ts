const MAX_PARAGRAPH_SENTENCES = 3;

const CODE_FENCE = /^\s*(?<fence>`{3,}|~{3,})/;
const HEADING_TABLE_QUOTE_OR_HTML = /^\s*(?:#{1,6}\s|[|><])/;
const LIST_MARKER = /^\s*(?:[-*+]|\d+[.)])\s+/;
const CODE_SPAN = /(?<ticks>`+).+?\k<ticks>/gs;
const LINK_TARGET = /\]\([^)]*\)/g;
const EMPHASIS_MARKS = /\*+/g;
const LETTER = /\p{L}/u;

const sentenceSegmenter = new Intl.Segmenter('en', { granularity: 'sentence' });

type Paragraph = { lineNumber: number; startOffset: number; endOffset: number; text: string };

export type LongParagraph = Paragraph & { sentenceCount: number };

/** One piece of text a write put into a doc, and the text it took the place of. */
export type WrittenPassage = { text: string; replacedText: string };

type OpenBlock = { fence: string | undefined; paragraph: Paragraph | undefined };

/** A list item counts as a paragraph of its own; code, tables, quotes, headings and HTML lines are none. */
function paragraphsOf(markdown: string): Paragraph[] {
  const paragraphs: Paragraph[] = [];
  const open: OpenBlock = { fence: undefined, paragraph: undefined };
  let startOffset = 0;

  for (const [index, line] of markdown.split('\n').entries()) {
    const isProse = isProseLine(line, open);
    if (!isProse || LIST_MARKER.test(line)) open.paragraph = undefined;

    const endOffset = startOffset + line.length;
    if (isProse && open.paragraph === undefined) {
      open.paragraph = { lineNumber: index + 1, startOffset, endOffset, text: line };
      paragraphs.push(open.paragraph);
    } else if (open.paragraph !== undefined) {
      open.paragraph.text += `\n${line}`;
      open.paragraph.endOffset = endOffset;
    }

    startOffset = endOffset + 1;
  }

  return paragraphs;
}

function isProseLine(line: string, open: OpenBlock): boolean {
  const fence = CODE_FENCE.exec(line)?.groups?.fence;

  if (open.fence !== undefined) {
    const isClosingFence = fence?.startsWith(open.fence) && line.trim() === fence;
    if (isClosingFence) open.fence = undefined;

    return false;
  }

  open.fence = fence;

  return fence === undefined && line.trim() !== '' && !HEADING_TABLE_QUOTE_OR_HTML.test(line);
}

function countSentences(paragraphText: string): number {
  const proseText = paragraphText
    .replace(LIST_MARKER, '')
    .replace(CODE_SPAN, 'code')
    .replace(LINK_TARGET, ']')
    .replace(EMPHASIS_MARKS, '')
    .replace(/\s+/g, ' ');

  return [...sentenceSegmenter.segment(proseText)].filter(({ segment }) => LETTER.test(segment)).length;
}

export function longParagraphsIn(markdown: string): LongParagraph[] {
  return paragraphsOf(markdown)
    .map(paragraph => ({ ...paragraph, sentenceCount: countSentences(paragraph.text) }))
    .filter(({ sentenceCount }) => sentenceCount > MAX_PARAGRAPH_SENTENCES);
}

function offsetsOf(text: string, markdown: string): number[] {
  const offsets: number[] = [];
  if (text === '') return offsets;

  for (let offset = markdown.indexOf(text); offset !== -1; offset = markdown.indexOf(text, offset + text.length)) {
    offsets.push(offset);
  }

  return offsets;
}

/** Leaves out the paragraphs a write only carried along unchanged, so an old doc is never sent back for its old text. */
export function longParagraphsWritten(markdown: string, passages: WrittenPassage[]): LongParagraph[] {
  const isWrittenBy = (paragraph: LongParagraph, { text, replacedText }: WrittenPassage) =>
    !replacedText.includes(paragraph.text) &&
    offsetsOf(text, markdown).some(offset => offset < paragraph.endOffset && offset + text.length > paragraph.startOffset);

  return longParagraphsIn(markdown).filter(paragraph => passages.some(passage => isWrittenBy(paragraph, passage)));
}

/** The reason to shorten the paragraphs, or null when there are none. */
export function longParagraphsReason(filePath: string, paragraphs: LongParagraph[]): string | null {
  if (paragraphs.length === 0) return null;

  const places = paragraphs.map(({ lineNumber, sentenceCount }) => `line ${lineNumber} (${sentenceCount} sentences)`).join(', ');

  return `${filePath} has a paragraph or list item past ${MAX_PARAGRAPH_SENTENCES} sentences at ${places} (project-docs skill, "The shape of every file"). ` +
    'Split each into shorter paragraphs or a list, or cut words, and check that every fact survives. ' +
    'Text quoted word for word goes in a blockquote, which this check skips.';
}
