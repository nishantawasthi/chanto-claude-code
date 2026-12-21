const UPSTREAM_BUG_WORDS = /\b(?:workaround|work-around|upstream|bug in|(?:library|driver|browser|sdk|framework|server) bug|known issue|until\b[^\n]{0,80}\bfixed)\b/i;
const LINK_SCHEME = /https?:\/\//i;
const LINK = /https?:\/\/\S+/gi;

/** A comment that names a bug in outside code and links to it, the one place a time-bound note is allowed. */
function isLinkedUpstreamWorkaround(commentText: string): boolean {
  return LINK_SCHEME.test(commentText) && UPSTREAM_BUG_WORDS.test(commentText.replace(LINK, ''));
}

export { isLinkedUpstreamWorkaround, UPSTREAM_BUG_WORDS };
