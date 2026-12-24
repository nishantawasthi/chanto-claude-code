const UPSTREAM_BUG_WORDS = /\b(?:workaround|work-around|upstream|bug in|(?:library|driver|browser|sdk|framework|server) bug|known issue|until\b[^\n]{0,80}\bfixed)\b|回避策|の(?:バグ|不具合)/i;
const LINK_SCHEME = /https?:\/\//i;
const LINK = /https?:\/\/\S+/gi;
const ISSUE_LINK = /\b(?:[\w-]+\.)+[a-z]{2,}\/\S*(?:(?:issues?|pull|merge_requests|bugs?|b|ticket)\/\d+|show_bug\.cgi\?id=\d+)/i;

/** A comment that names a bug in outside code and links to it, the one place a time-bound note is allowed. */
function isLinkedUpstreamWorkaround(noteText: string): boolean {
  return LINK_SCHEME.test(noteText) && UPSTREAM_BUG_WORDS.test(noteText.replace(LINK, ''));
}

/** True for a linked workaround, and for a comment whose link is a bug report, because the link alone shows where the bug lives. */
function citesUpstreamBug(noteText: string): boolean {
  return isLinkedUpstreamWorkaround(noteText) || ISSUE_LINK.test(noteText);
}

export { citesUpstreamBug, isLinkedUpstreamWorkaround, UPSTREAM_BUG_WORDS };
