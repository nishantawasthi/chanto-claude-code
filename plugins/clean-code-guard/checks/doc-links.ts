import { LICENSE_NOTICE } from './comments.ts';
import { UPSTREAM_BUG_WORDS } from './upstream-workaround.ts';
import { commentNotesOf } from './comment-blocks.ts';
import type { CommentNote } from './comment-blocks.ts';
import type { CommentMarker } from './source-text.ts';

type DocLink = { line: number, text: string };
type DocLinkContext = { existingLines?: Set<string>, originRepo?: string | null };

const URL_CHARACTERS = String.raw`[^\s)>\]'"\`,]*`;
const LINK = new RegExp(String.raw`https?:\/\/${URL_CHARACTERS}|(?<![\w.@/-])(?:[\w-]+\.)+[a-z]{2,}\/${URL_CHARACTERS}`, 'gi');
const SCHEME = /^https?:\/\//i;
const DOCS_PATH = /(?:(?<![\w/.-])|(?<=\.\.\/))docs\/[\w-]|\b(?:see|per|in|from)\s+[\w./-]*[\w-]\.mdx?\b|\([^()]*[\w-]\.mdx?\b[^()]*(?:\d{4}-\d\d-\d\d|section|§|#)[^()]*\)/i;
const DOC_TOOL_HOSTS = [
  /(^|\.)atlassian\.net$/, /jira/, /confluence/, /youtrack/, /(^|\.)linear\.app$/, /(^|\.)notion\.(so|site)$/,
  /^(docs|drive)\.google\.com$/, /(^|\.)(figma|miro|asana|trello|slack|shortcut)\.com$/, /^app\.clickup\.com$/,
];
const OUTSIDE_TRACKER_HOSTS = [/(^|\.)atlassian\.net$/, /jira/, /youtrack/];
const GITHUB_ISSUE_OR_PULL = /^(?:www\.)?github\.com\/([\w.-]+\/[\w.-]+)\/(?:issues|pull)\/\d+/i;

function isDocToolLink(link: string, originRepo: string | null, isUpstreamBugNote: boolean): boolean {
  const address = link.replace(SCHEME, '');
  const host = address.split(/[/:?#]/)[0].toLowerCase();
  if (DOC_TOOL_HOSTS.some(pattern => pattern.test(host))) return !(isUpstreamBugNote && OUTSIDE_TRACKER_HOSTS.some(pattern => pattern.test(host)));

  const issueRepo = address.match(GITHUB_ISSUE_OR_PULL)?.[1].toLowerCase();
  return originRepo !== null && issueRepo === originRepo;
}

function holdsDocLink(commentLine: string, noteText: string, originRepo: string | null): boolean {
  const links = commentLine.match(LINK) ?? [];
  const isUpstreamBugNote = UPSTREAM_BUG_WORDS.test(noteText);
  if (links.some(link => isDocToolLink(link, originRepo, isUpstreamBugNote))) return true;
  return DOCS_PATH.test(commentLine.replace(LINK, ' '));
}

function docLinksIn(note: CommentNote, contentLines: string[], { existingLines = new Set<string>(), originRepo = null }: DocLinkContext): DocLink[] {
  const noteText = note.lines.join('\n');
  return note.lines.flatMap((commentLine, index) => {
    const lineNumber = note.firstLine + index;
    const fullLine = contentLines[lineNumber - 1].trim();
    const isExempt = existingLines.has(fullLine) || LICENSE_NOTICE.test(commentLine);
    return !isExempt && holdsDocLink(commentLine, noteText, originRepo) ? [{ line: lineNumber, text: fullLine }] : [];
  });
}

/** Comment and docstring lines written in this snippet that link to a spec, a ticket, a design doc or a docs file. */
function findDocLinks(content: string, marker: CommentMarker, context: DocLinkContext = {}): DocLink[] {
  const contentLines = content.split('\n');
  return commentNotesOf(content, marker).flatMap(note => docLinksIn(note, contentLines, context));
}

export { findDocLinks };
