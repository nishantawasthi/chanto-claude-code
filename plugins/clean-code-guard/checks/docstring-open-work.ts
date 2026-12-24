import { docstringBlocksOf } from './docstrings.ts';
import { openWorkRuleOf } from './open-work.ts';
import { blankStringLiterals, indentedBlockEndIndex } from './source-text.ts';
import type { DocstringBlock, DocstringContext } from './docstrings.ts';
import type { SlopHit } from './comments.ts';

const CLOSING_QUOTES = /("""|''')$/;
const DOCTEST_LINE = /^(>>>|\.\.\.)/;
const EXAMPLE_HEADER = /^\s*(examples?|usage)\s*:$|::$/i;

/** Indexes of the lines indented under an `Example:` header or a line that ends in `::`. */
function exampleLineIndexesOf(bodyLines: string[]): Set<number> {
  const exampleLineIndexes = new Set<number>();

  for (const [headerIndex, bodyLine] of bodyLines.entries()) {
    if (!EXAMPLE_HEADER.test(bodyLine.trimEnd())) continue;
    const endIndex = indentedBlockEndIndex(bodyLines, headerIndex, bodyLine.search(/\S/));
    for (let index = headerIndex + 1; index <= endIndex; index++) exampleLineIndexes.add(index);
  }
  return exampleLineIndexes;
}

function openWorkIn(block: DocstringBlock, contentLines: string[]): SlopHit[] {
  const bodyLines = contentLines.slice(block.firstLine, block.firstLine - 1 + block.lines.length);
  const exampleLineIndexes = exampleLineIndexesOf(bodyLines);
  const noteText = block.lines.join('\n');

  return bodyLines.flatMap((bodyLine, index) => {
    const trimmed = bodyLine.trim();
    if (DOCTEST_LINE.test(trimmed)) return [];

    const prose = trimmed.replace(CLOSING_QUOTES, '');
    const checkedText = exampleLineIndexes.has(index) ? blankStringLiterals(prose, '#') : prose;
    const rule = openWorkRuleOf(checkedText, noteText);
    return rule ? [{ line: block.firstLine + index + 1, text: trimmed, rule }] : [];
  });
}

/** Open-work notes and shortcut excuses on the lines after the first of a Python docstring, which the comment scan does not read. */
function findDocstringOpenWork(content: string, context: DocstringContext): SlopHit[] {
  const contentLines = content.split('\n');
  return docstringBlocksOf(content, 'python', context).flatMap(block => openWorkIn(block, contentLines));
}

export { findDocstringOpenWork };
