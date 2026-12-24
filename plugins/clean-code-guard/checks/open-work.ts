import { isLinkedUpstreamWorkaround } from './upstream-workaround.ts';
import { normalizeCommentText } from './source-text.ts';

const MARKER = 'TODO|FIXME|HACK|XXX';
const DOMAIN_NOUN = '(?:items?|lists?|apps?|rows?|records?|tables?|markers?|comments?|columns?|attempts?|state|status)\\b';
const MARKER_NOUN = '(?:markers?|comments?)\\b';
const MARKER_WORD_AT_START = new RegExp(`^@?(?:${MARKER.toLowerCase()})\\b(?!-[a-z])(?!\\s+${DOMAIN_NOUN})`);
const MARKER_WITH_COLON_OR_OWNER = new RegExp(`\\b(?:${MARKER})(?:\\(\\w|:(?!\\s*(?:,|and\\b|or\\b|${MARKER_NOUN})))`);
const MARKER_AFTER_PUNCTUATION = new RegExp(`[,.;]\\s+(?:${MARKER})\\b(?!\\s*(?:,|\\(|or\\b|and\\b))|\\s--\\s+(?:${MARKER})\\b(?!\\s+${DOMAIN_NOUN})`);
const MARKER_AFTER_DIRECTIVE = new RegExp(`\\b(?:noqa|nolint|nosec|type:\\s*ignore|ts-ignore|ts-expect-error|eslint-[\\w-]+|pragma)\\b.*\\b(?:${MARKER})\\b(?!\\s+${DOMAIN_NOUN})`);
const OPEN_WORK_LABEL = /^(to[- ]do|fix)\s*:|^(tbd|wip)\s*([:.,!(-]|$)/;
const OPEN_WORK_MARKERS = [MARKER_WORD_AT_START, MARKER_WITH_COLON_OR_OWNER, MARKER_AFTER_PUNCTUATION, MARKER_AFTER_DIRECTIVE, OPEN_WORK_LABEL];
const NAME_STARTING_WITH_HACK = /^[\s*]*Hack [A-Z][a-z]/;

const QUICK_AND_DIRTY = /\b(quick[- ]?fix|quick (and dirty|hack|patch|workaround)|(dirty|ugly|nasty) hack|band[- ]?aid|kludg(e|y)|hacky|(?<!\bnot )a hack(?! attempts?\b)|tech(nical)? debt)\b/;
const STOPGAP = /\bstopgap(?=\s*($|[.,;:!)-]|(until|for|while|fix|patch|hack|measure|solution|workaround)\b))/;
const SHORTCUT_LABEL = /\bas a shortcut\b|^shortcut\s*:/;
const FIX_LATER = /\b(fix|revisit|refactor|clean up|tidy up) (this |it )?(properly )?later(?=\s*($|[.,;!]))|\bproper fix later\b|^later,? we (should|can|could|need to)\b/;
const NOT_IDEAL = /\bnot ideal,? but (it )?works\b/;
const FAKED_FOR_NOW = /\b(hard-?coded|stubbed|faked) (for (the )?(demo|now|moment|launch|time being)|until)\b/;
const GOOD_ENOUGH = /\bgood enough(?=\s*($|[.,;)!]|for now))/;
const JAPANESE_FIX_LATER = /とりあえず|(後|あと)で(直す|直します|修正(する|します|予定|\s*$|[。、.,]))/;
const SHORTCUT_EXCUSES = [QUICK_AND_DIRTY, STOPGAP, SHORTCUT_LABEL, FIX_LATER, NOT_IDEAL, FAKED_FOR_NOW, GOOD_ENOUGH, JAPANESE_FIX_LATER];

const FOR_NOW = /\b(for now(?!,? (by|under) (the )?(law|contract)\b)|for the time being|for the moment(?! of\b))\b|^in the meantime\b|\bin the meantime[.!]?$/;
const TEMPORARY_FIX = /\b(temporary|temp|interim|short[- ]term) (fix|patch|workaround|hack|solution)\b(?! files?\b)|^temporary\s*(:|$)|^temp$|\btemporary until\b/;
const TEMPORARILY_DONE = /\btemporarily (disabl|skip|remov|hard-?cod|comment|bypass|stub)\w*/;
const UNTIL_WE_FIX = /\buntil we (fix|migrate|refactor|clean|rewrite|replace|switch|upgrade|have time(?! left\b)|get (to|around))\b/;
const REMOVE_ONCE_DONE = /\b(remove|delete|drop|revert) (this |it )?(once|when|after) ((the )?(launch|release)\b|we(( a|')re| have|'ve)? (migrat|upgrad|launch|releas|ship|mov|switch|replac|rewrit|refactor|fix|drop|finish|clean|live|go live))/;
const MONKEY_PATCH = /\bmonkey[- ]patch(ed)?\b/;
const BUG_LABEL = /^bug\s*:/;
const JAPANESE_TEMPORARY_FIX = /(暫定(的[にな])?|一時的な|仮)(対応|対処|回避|実装|修正)|暫定(で|的に)|(一旦|いったん)(これで|この|固定|ハードコード|無効|スキップ|コメントアウト|対応)/;
const EXCUSES_A_LINKED_WORKAROUND_MAY_USE = [FOR_NOW, TEMPORARY_FIX, TEMPORARILY_DONE, UNTIL_WE_FIX, REMOVE_ONCE_DONE, MONKEY_PATCH, BUG_LABEL, JAPANESE_TEMPORARY_FIX];

/** Names the rule when a comment line announces open work or excuses a shortcut; the note is every line of its comment, where a workaround for a bug in outside code carries its link. */
function openWorkRuleOf(commentText: string, noteText: string): string | null {
  const trimmed = commentText.trim();
  const text = normalizeCommentText(commentText);
  if (SHORTCUT_EXCUSES.some(pattern => pattern.test(text))) return 'excuses a shortcut';

  const hasMarker = OPEN_WORK_MARKERS.some(pattern => pattern.test(text) || pattern.test(trimmed));
  if (hasMarker && !NAME_STARTING_WITH_HACK.test(commentText)) return 'todo in code';

  if (isLinkedUpstreamWorkaround(noteText)) return null;
  return EXCUSES_A_LINKED_WORKAROUND_MAY_USE.some(pattern => pattern.test(text)) ? 'excuses a shortcut' : null;
}

export { openWorkRuleOf };
