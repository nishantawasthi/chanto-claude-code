import test from 'node:test';
import assert from 'node:assert';
import { findDocLinks } from './doc-links.ts';
import type { CommentMarker } from './source-text.ts';

const originRepo = 'acme/shop';
const linkLinesOf = (content: string, marker: CommentMarker = '//') => findDocLinks(content, marker, { originRepo }).map(link => link.line);

const docLinks = [
  ['docs folder path', '// See docs/decisions.md\nrun();'],
  ['relative docs folder path', '// Spec in ../docs/specs/billing.md\nrun();'],
  ['markdown file', '// Rules in SKILL.md\nrun();'],
  ['markdown file after see', '// see CONTRIBUTING.md\nrun();'],
  ['markdown file with a date in parentheses', '// Tax rounds down (decisions.md, 2026-12-17)\nrun();'],
  ['markdown file with a section in parentheses', '// Tax rounds down (billing.md section 3)\nrun();'],
  ['jira link with no bug note', '// https://jira.mongodb.org/browse/SERVER-12345\nrun();'],
  ['trailing comment', 'run(); // see docs/billing.md'],
  ['jsdoc see tag', '/**\n * Integer cents.\n * @see docs/billing.md\n */\nfunction total() {}'],
  ['jira cloud', '// https://acme.atlassian.net/browse/PAY-12\nrun();'],
  ['jira server', '// https://jira.acme.com/browse/PAY-12\nrun();'],
  ['confluence', '// https://confluence.acme.com/display/PAY\nrun();'],
  ['youtrack', '// https://youtrack.acme.com/issue/PAY-12\nrun();'],
  ['linear', '// https://linear.app/acme/issue/PAY-12\nrun();'],
  ['linear without a scheme', '// linear.app/acme/issue/PAY-12\nrun();'],
  ['notion', '// https://www.notion.so/acme/Billing-123\nrun();'],
  ['notion site', '// https://acme.notion.site/Billing-123\nrun();'],
  ['google docs', '// https://docs.google.com/document/d/123\nrun();'],
  ['google drive', '// https://drive.google.com/file/d/123\nrun();'],
  ['figma', '// https://www.figma.com/file/123/Checkout\nrun();'],
  ['miro', '// https://miro.com/app/board/123\nrun();'],
  ['asana', '// https://app.asana.com/0/123\nrun();'],
  ['trello', '// https://trello.com/c/123\nrun();'],
  ['clickup', '// https://app.clickup.com/t/123\nrun();'],
  ['slack', '// https://acme.slack.com/archives/C123/p456\nrun();'],
  ['shortcut', '// https://app.shortcut.com/acme/story/123\nrun();'],
  ['issue in this repo', '// https://github.com/acme/shop/issues/12\nrun();'],
  ['pull request in this repo, any case', '// https://github.com/Acme/Shop/pull/34\nrun();'],
  ['notion link beside a workaround note', '// Workaround, see https://www.notion.so/acme/Login-flow-123\nrun();'],
] as const;

for (const [shape, content] of docLinks) {
  test(`flags a comment that links to a doc or a ticket: ${shape}`, () => {
    assert.strictEqual(linkLinesOf(content).length, 1);
  });
}

test('flags doc links in python comments and docstrings, and in sql comments', () => {
  assert.deepStrictEqual(linkLinesOf('# See docs/billing.md\ntotal = 1', '#'), [1]);
  assert.deepStrictEqual(linkLinesOf('def total():\n    """Integer cents,\n    see docs/billing.md."""\n    return 1', '#'), [3]);
  assert.deepStrictEqual(linkLinesOf('-- See docs/billing.md\nSELECT 1;', '--'), [1]);
});

test('reports the line of the link with its text', () => {
  assert.deepStrictEqual(findDocLinks('run();\n  // See docs/billing.md', '//'), [{ line: 2, text: '// See docs/billing.md' }]);
});

const allowedLinks = [
  ['readme as the subject of a sentence', '// README.md is required by the plugin directory, so an empty one still counts as zero.\nrun();'],
  ['docs url path in a sentence', '// The gateway serves /docs/ without a session.\nrun();'],
  ['jira link of a driver workaround', '// Workaround for https://jira.mongodb.org/browse/SERVER-12345 until the driver is fixed.\nrun();'],
  ['atlassian link of an upstream bug', '// Upstream bug in the ORM, https://hibernate.atlassian.net/browse/HHH-1234\nrun();'],
  ['tracker link on the line after a workaround note', '// Safari 17 drops Set-Cookie on a 302, workaround:\n// https://jira.example.org/browse/WEB-1\nrun();'],
  ['issue in another repo', '// Node 22 drops the header, https://github.com/nodejs/node/issues/123\nrun();'],
  ['file in this repo on github', '// https://github.com/acme/shop/blob/main/README.md\nrun();'],
  ['standard', '// Retry-After may be a date, RFC 9110\nrun();'],
  ['mdn page under docs', '// https://developer.mozilla.org/en-US/docs/Web/API/fetch\nrun();'],
  ['library docs', '// https://nodejs.org/docs/latest/api/fs.html\nrun();'],
  ['library docs host', '// https://docs.python.org/3/library/re.html\nrun();'],
  ['todo keeps its ticket', '// TODO(ann): drop after https://acme.atlassian.net/browse/PAY-12\nlegacy();'],
  ['todo keeps its docs path', '// TODO(ann): move to docs/billing.md\nlegacy();'],
  ['licence notice', '// Licensed under the MIT licence, see LICENSE.md\nexport {};'],
  ['markdown glob', '// Skips *.md files\nrun();'],
  ['folder ending in docs', '// Reads the mydocs/ folder\nrun();'],
  ['path in a string', "const guide = 'docs/guide.md';"],
  ['ticket in a string', "const ticketUrl = 'https://acme.atlassian.net/browse/PAY-12';"],
] as const;

for (const [shape, content] of allowedLinks) {
  test(`lets a comment through: ${shape}`, () => {
    assert.deepStrictEqual(linkLinesOf(content), []);
  });
}

test('lets an issue link through when the repo of the file is unknown', () => {
  assert.deepStrictEqual(findDocLinks('// https://github.com/acme/shop/issues/12\nrun();', '//', { originRepo: null }), []);
});

test('lets a link through when its line predates the write', () => {
  const existingLines = new Set(['// See docs/decisions.md']);
  assert.deepStrictEqual(findDocLinks('// See docs/decisions.md\nrun();', '//', { existingLines }), []);
});
