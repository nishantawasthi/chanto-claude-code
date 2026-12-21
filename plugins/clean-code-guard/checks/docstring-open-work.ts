import { docstringBlocksOf } from './docstrings.ts';
import { openWorkRuleOf } from './open-work.ts';
import type { DocstringContext } from './docstrings.ts';
import type { SlopHit } from './comments.ts';

const CLOSING_QUOTES = /("""|''')$/;
const DOCTEST_LINE = /^(>>>|\.\.\.)/;

/** Open-work notes and shortcut excuses on the lines after the first of a Python docstring, which the comment scan does not read. */
function findDocstringOpenWork(content: string, context: DocstringContext): SlopHit[] {
  return docstringBlocksOf(content, 'python', context).flatMap(block =>
    block.lines.slice(1).flatMap((bodyLine, index) => {
      const rule = DOCTEST_LINE.test(bodyLine) ? null : openWorkRuleOf(bodyLine.replace(CLOSING_QUOTES, ''));
      return rule ? [{ line: block.firstLine + index + 1, text: bodyLine, rule }] : [];
    }));
}

export { findDocstringOpenWork };
