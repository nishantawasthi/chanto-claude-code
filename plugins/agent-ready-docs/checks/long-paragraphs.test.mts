import test from 'node:test';
import assert from 'node:assert';

import { longParagraphsAdded, longParagraphsIn, longParagraphsReason } from './long-paragraphs.ts';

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
  { behaviour: 'abbreviations end no sentence', markdown: 'Use a runtime, e.g. Node. Dr. Smith vs. Mr. Jones, i.e. The Case. It ends.', longLines: [] },
  { behaviour: 'front matter is skipped', markdown: `---\ndescription: ${FOUR_SENTENCES}\n---\n\n${FOUR_SENTENCES}`, longLines: [5] },
  { behaviour: 'prose between two rules is no front matter', markdown: `---\n\n${FOUR_SENTENCES}\n\n---`, longLines: [3] },
  { behaviour: 'an indented code block is skipped', markdown: `Run this:\n\n    ${FOUR_SENTENCES}\n\n${FOUR_SENTENCES}`, longLines: [5] },
  { behaviour: 'an indented paragraph of a list item counts', markdown: `1. One step.\n\n    ${FOUR_SENTENCES}`, longLines: [3] },
  { behaviour: 'a table without outer pipes is skipped', markdown: `Name | Use\n--- | ---\nBoard | ${FOUR_SENTENCES}\n\n${FOUR_SENTENCES}`, longLines: [5] },
];

for (const { behaviour, markdown, longLines } of MARKDOWN_CASES) {
  test(behaviour, () => assert.deepStrictEqual(lineNumbersOfLongParagraphs(markdown), longLines));
}

const OLD_LONG_PARAGRAPH = 'The old text starts. It goes on. It goes further. It ends here.';
const DOC = `${OLD_LONG_PARAGRAPH}\n\n${FOUR_SENTENCES}\n`;

const WRITE_CASES = [
  { behaviour: 'a new file is checked whole', previousMarkdown: '', longLines: [1, 3] },
  { behaviour: 'a paragraph that grows too long is named', previousMarkdown: `${OLD_LONG_PARAGRAPH}\n\n${THREE_SENTENCES}\n`, longLines: [3] },
  { behaviour: 'an old paragraph that moved is not named', previousMarkdown: `${FOUR_SENTENCES}\n\n${OLD_LONG_PARAGRAPH}\n`, longLines: [] },
  { behaviour: 'old text that lost its list number and line breaks is not named', previousMarkdown: `1. ${OLD_LONG_PARAGRAPH.replaceAll('. ', '.\n   ')}\n`, longLines: [3] },
];

for (const { behaviour, previousMarkdown, longLines } of WRITE_CASES) {
  test(behaviour, () => {
    assert.deepStrictEqual(longParagraphsAdded(DOC, previousMarkdown).map(({ lineNumber }) => lineNumber), longLines);
  });
}

test('the reason names the file, each line and its sentence count', () => {
  const reason = longParagraphsReason('docs/plan.md', longParagraphsIn(DOC)) ?? '';

  assert.match(reason, /^docs\/plan\.md .*line 1 \(4 sentences\), line 3 \(4 sentences\)/);
  assert.strictEqual(longParagraphsReason('docs/plan.md', []), null);
});
