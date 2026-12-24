import test from 'node:test';
import assert from 'node:assert';

import { longParagraphsIn, longParagraphsReason, longParagraphsWritten } from './long-paragraphs.ts';

const THREE_SENTENCES = 'The board starts. It reads the files. It shows them.';
const FOUR_SENTENCES = `${THREE_SENTENCES} Then it waits.`;

const lineNumbersOfLongParagraphs = (markdown: string) => longParagraphsIn(markdown).map(({ lineNumber }) => lineNumber);

const MARKDOWN_CASES = [
  { behaviour: 'a paragraph of three sentences may stay', markdown: THREE_SENTENCES, longLines: [] },
  { behaviour: 'a paragraph of four sentences is named by its line', markdown: `# Title\n\n${FOUR_SENTENCES}\n`, longLines: [3] },
  { behaviour: 'a paragraph wrapped over several lines counts as one', markdown: FOUR_SENTENCES.replaceAll('. ', '.\n'), longLines: [1] },
  { behaviour: 'each list item counts on its own', markdown: `- ${THREE_SENTENCES}\n- ${FOUR_SENTENCES}\n1. ${THREE_SENTENCES}`, longLines: [2] },
  { behaviour: 'an indented item under a paragraph starts a new one', markdown: `${THREE_SENTENCES}\n  - ${THREE_SENTENCES}`, longLines: [] },
  { behaviour: 'stops inside code, links and file names end no sentence', markdown: 'Run `a. B. C. D.` in [the guide](https://example.com/A. B. C.) for Node.js 22.18. Then stop.', longLines: [] },
  { behaviour: 'bold sentences count like plain ones', markdown: '**The board starts.** It reads the files. **It shows them.** Then it waits.', longLines: [1] },
  { behaviour: 'a quote, a table row, a heading and an HTML line are skipped', markdown: ['> ', '| ', '## ', '<p>'].map(start => start + FOUR_SENTENCES).join('\n\n'), longLines: [] },
  { behaviour: 'a code block is skipped to its own closing fence', markdown: `\`\`\`\`md\n\`\`\`\n${FOUR_SENTENCES}\n\`\`\`\n${FOUR_SENTENCES}\n\`\`\`\`\n\n${FOUR_SENTENCES}`, longLines: [8] },
];

for (const { behaviour, markdown, longLines } of MARKDOWN_CASES) {
  test(behaviour, () => assert.deepStrictEqual(lineNumbersOfLongParagraphs(markdown), longLines));
}

const OLD_LONG_PARAGRAPH = 'The old text starts. It goes on. It goes further. It ends here.';
const DOC = `${OLD_LONG_PARAGRAPH}\n\n${FOUR_SENTENCES}\n`;

const WRITE_CASES = [
  { behaviour: 'a new file is checked whole', passage: { text: DOC, replacedText: '' }, longLines: [1, 3] },
  { behaviour: 'an edit names only the paragraph it wrote', passage: { text: FOUR_SENTENCES, replacedText: THREE_SENTENCES }, longLines: [3] },
  { behaviour: 'an edit that makes a paragraph too long names it', passage: { text: ' Then it waits.', replacedText: '' }, longLines: [3] },
  { behaviour: 'an old paragraph carried along unchanged is not named', passage: { text: DOC, replacedText: `${OLD_LONG_PARAGRAPH}\n` }, longLines: [3] },
  { behaviour: 'an edit that only removes text names nothing', passage: { text: '', replacedText: 'A removed line.' }, longLines: [] },
];

for (const { behaviour, passage, longLines } of WRITE_CASES) {
  test(behaviour, () => {
    assert.deepStrictEqual(longParagraphsWritten(DOC, [passage]).map(({ lineNumber }) => lineNumber), longLines);
  });
}

test('the reason names the file, each line and its sentence count', () => {
  const reason = longParagraphsReason('docs/plan.md', longParagraphsIn(DOC)) ?? '';

  assert.match(reason, /^docs\/plan\.md .*line 1 \(4 sentences\), line 3 \(4 sentences\)/);
  assert.strictEqual(longParagraphsReason('docs/plan.md', []), null);
});
