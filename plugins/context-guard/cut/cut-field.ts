import { outlineOf } from './outline.ts';

const HEAD_SHARE = 0.6;
const READ_EXAMPLE_LINES = 100;

export type FieldCutRequest = {
  fieldName: string,
  text: string,
  budgetChars: number,
  outlineLimitChars: number,
  firstLineInFile: number,
  savedFilePath: string,
};

type MarkerFacts = {
  fieldName: string,
  savedFilePath: string,
  cutChars: number,
  firstCutLine: number,
  lastCutLine: number,
};

function markerText({ fieldName, savedFilePath, cutChars, firstCutLine, lastCutLine }: MarkerFacts, outline: string): string {
  const quotedPath = JSON.stringify(savedFilePath);

  return `\n[context-guard] Cut ${cutChars} characters of ${fieldName} here, lines ${firstCutLine} to ${lastCutLine} of ${savedFilePath}` +
    `\nRead a slice with file(${quotedPath}).slice(${firstCutLine}, ${READ_EXAMPLE_LINES}) or search with rg pattern ${quotedPath}` +
    `${outline}\n`;
}

function lineIndexAt(text: string, charIndex: number): number {
  let lineIndex = 0;

  for (let newlineIndex = text.indexOf('\n'); newlineIndex !== -1 && newlineIndex < charIndex; newlineIndex = text.indexOf('\n', newlineIndex + 1)) {
    lineIndex += 1;
  }

  return lineIndex;
}

function isLowSurrogateAt(text: string, charIndex: number): boolean {
  const charCode = text.charCodeAt(charIndex);
  return charCode >= 0xdc00 && charCode <= 0xdfff;
}

// A cut moves to a line break only when that keeps at least half of the kept part, so one long line is still cut.
function snapHeadEnd(text: string, targetEnd: number): number {
  if (targetEnd === 0) return 0;

  const lineEnd = text.lastIndexOf('\n', targetEnd - 1) + 1;
  const headEnd = lineEnd * 2 >= targetEnd ? lineEnd : targetEnd;
  return isLowSurrogateAt(text, headEnd) ? headEnd - 1 : headEnd;
}

function snapTailStart(text: string, targetStart: number): number {
  if (targetStart >= text.length) return text.length;

  const newlineIndex = text.indexOf('\n', Math.max(targetStart - 1, 0));
  const lineStart = newlineIndex === -1 ? text.length : newlineIndex + 1;
  const tailStart = (text.length - lineStart) * 2 >= text.length - targetStart ? lineStart : targetStart;
  return isLowSurrogateAt(text, tailStart) ? tailStart + 1 : tailStart;
}

/** Keeps the first 60% and last 40% of what fits beside the marker and outline, so the result is never longer than budgetChars. */
export function cutField(request: FieldCutRequest): string {
  const { text, budgetChars, outlineLimitChars, firstLineInFile } = request;
  const lastLineInFile = firstLineInFile + lineIndexAt(text, text.length);
  const wholeCut = { ...request, cutChars: text.length, firstCutLine: firstLineInFile, lastCutLine: lastLineInFile };
  const markerBoundChars = markerText({ ...wholeCut, firstCutLine: lastLineInFile }, '').length;
  if (budgetChars <= markerBoundChars) return markerText(wholeCut, '').slice(0, budgetChars);

  const outlineRoomChars = Math.min(outlineLimitChars, budgetChars - markerBoundChars);
  const keptChars = budgetChars - markerBoundChars - outlineRoomChars;
  const headTargetChars = Math.floor(keptChars * HEAD_SHARE);
  const headEnd = snapHeadEnd(text, headTargetChars);
  const tailStart = snapTailStart(text, text.length - (keptChars - headTargetChars));

  const firstCutLine = firstLineInFile + lineIndexAt(text, headEnd);
  const lastCutLine = firstLineInFile + lineIndexAt(text, Math.max(tailStart - 1, headEnd));
  const outline = outlineOf(text.slice(headEnd, tailStart), firstCutLine, outlineRoomChars);
  const marker = markerText({ ...request, cutChars: tailStart - headEnd, firstCutLine, lastCutLine }, outline);

  return text.slice(0, headEnd) + marker + text.slice(tailStart);
}
