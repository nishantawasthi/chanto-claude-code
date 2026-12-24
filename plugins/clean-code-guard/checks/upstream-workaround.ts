const UPSTREAM_BUG_WORDS = /\b(?:workaround|work-around|upstream|bug in|(?:library|driver|browser|sdk|framework|server) bug|known issue|until\b[^\n]{0,80}\bfixed)\b|回避策|の(?:バグ|不具合)/i;
const LINK_SCHEME = /https?:\/\//i;
const LINK = /https?:\/\/\S+/gi;
const BUG_REPORT_LINK_ALONE = /^[\s/*#-]*https?:\/\/\S+\/(?:(?:issues?|bugs?|ticket)\/\d+|show_bug\.cgi\?id=\d+)\S*\s*(?:\*\/)?\s*$/i;

/** A comment that names a bug in outside code and links to it, the one place a time-bound note is allowed. */
function isLinkedUpstreamWorkaround(noteText: string): boolean {
  return LINK_SCHEME.test(noteText) && UPSTREAM_BUG_WORDS.test(noteText.replace(LINK, ''));
}

/** True for a comment line that holds a link to a bug report and nothing else. */
function isBugReportLink(commentLine: string): boolean {
  return BUG_REPORT_LINK_ALONE.test(commentLine);
}

export { isBugReportLink, isLinkedUpstreamWorkaround, UPSTREAM_BUG_WORDS };
