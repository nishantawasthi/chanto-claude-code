import path from 'path';
import { docstringBlocksOf, isPreexisting, textLinesOf } from './docstrings.ts';
import { docstringStyleFor } from './source-text.ts';
import type { DocstringContext } from './docstrings.ts';

type SignatureSections = { line: number, sections: string[] };
type SectionFinder = (textLines: string[]) => string[];

const TYPED_SCRIPT_EXTENSIONS = new Set(['.ts', '.tsx', '.mts', '.cts']);
const SIGNATURE_SECTION_TITLES = 'Args|Arguments|Parameters|Params|Returns|Return|Yields';
const GOOGLE_SECTION_HEADER = new RegExp(`^(${SIGNATURE_SECTION_TITLES}):$`);
const NUMPY_SECTION_TITLE = new RegExp(`^(${SIGNATURE_SECTION_TITLES})$`);
const NUMPY_SECTION_UNDERLINE = /^-{3,}$/;
const JSDOC_BRACE_TYPED_TAG = /@(?:param|arg|argument|returns?)\s*\{(?!@)[^}]*\}?/g;

function pythonSignatureSectionsOf(textLines: string[]): string[] {
  return textLines.filter((textLine, index) => {
    const isNumpySection = NUMPY_SECTION_TITLE.test(textLine) && NUMPY_SECTION_UNDERLINE.test(textLines[index + 1] ?? '');
    return GOOGLE_SECTION_HEADER.test(textLine) || isNumpySection;
  });
}

function jsdocBraceTypedTagsOf(textLines: string[]): string[] {
  return textLines.flatMap(textLine => textLine.match(JSDOC_BRACE_TYPED_TAG) ?? []);
}

/** Plain JavaScript keeps its JSDoc brace types, because there they are the only types. */
function sectionFinderFor(filePath: string): SectionFinder | null {
  const style = docstringStyleFor(filePath);
  if (style === 'python') return pythonSignatureSectionsOf;

  const isTypedScript = TYPED_SCRIPT_EXTENSIONS.has(path.extname(filePath).toLowerCase());
  return style === 'jsdoc' && isTypedScript ? jsdocBraceTypedTagsOf : null;
}

/** Docstrings written in this snippet that repeat the signature in a parameters or returns section, or in JSDoc brace types. */
function findDocstringSections(content: string, filePath: string, context: DocstringContext = {}): SignatureSections[] {
  const findSections = sectionFinderFor(filePath);
  const style = docstringStyleFor(filePath);
  if (!findSections || !style) return [];

  const { existingLines = new Set<string>() } = context;
  return docstringBlocksOf(content, style, context)
    .filter(block => !isPreexisting(block, existingLines))
    .map(block => ({ line: block.firstLine, sections: findSections(textLinesOf(block)) }))
    .filter(({ sections }) => sections.length > 0);
}

export { findDocstringSections };
