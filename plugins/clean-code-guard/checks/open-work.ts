import { isLinkedUpstreamWorkaround } from './upstream-workaround.ts';
import { normalizeCommentText } from './source-text.ts';

const MARKER_WORD_AT_START = /^@?(todo|fixme|hack|xxx)\b(?!-[a-z])(?!\s+(items?|lists?|apps?|rows?|records?|tables?|markers?|comments?|columns?|state|status)\b)/;
const MARKER_WITH_COLON_OR_OWNER = /\b(TODO|FIXME|HACK|XXX)(\(\w|:)/;
const MARKER_AFTER_PUNCTUATION = /[,.;]\s+(TODO|FIXME|HACK|XXX)\b(?!\s*(,|\(|or\b|and\b))|\s--\s+(TODO|FIXME|HACK|XXX)\b/;
const MARKER_AFTER_DIRECTIVE = /\b(noqa|nolint|nosec|type:\s*ignore|ts-ignore|ts-expect-error|eslint-[\w-]+|pragma)\b.*\b(TODO|FIXME|HACK|XXX)\b/;
const OPEN_WORK_MARKERS = [MARKER_WORD_AT_START, MARKER_WITH_COLON_OR_OWNER, MARKER_AFTER_PUNCTUATION, MARKER_AFTER_DIRECTIVE];

const QUICK_AND_DIRTY = /\b(quick[- ]?fix|quick (and dirty|hack|patch|workaround)|(dirty|ugly|nasty) hack|band[- ]?aid|stopgap|kludg(e|y)|hacky|a hack|tech(nical)? debt)\b/;
const SHORTCUT_LABEL = /\bas a shortcut\b|^shortcut\s*:/;
const FIX_LATER = /\b(fix|revisit|refactor|clean up|tidy up) (this |it )?(properly )?later(?=\s*($|[.,;!]))|\bproper fix later\b|^later,? we (should|can|could|need to)\b/;
const NOT_IDEAL = /\bnot ideal,? but (it )?works\b/;
const FAKED_FOR_NOW = /\b(hard-?coded|stubbed|faked) (for (the )?(demo|now|moment|launch|time being)|until)\b/;
const GOOD_ENOUGH = /\bgood enough(?=\s*($|[.,;)!]|for now))/;
const SHORTCUT_EXCUSES = [QUICK_AND_DIRTY, SHORTCUT_LABEL, FIX_LATER, NOT_IDEAL, FAKED_FOR_NOW, GOOD_ENOUGH];

const FOR_NOW = /\b(for now|for the time being|for the moment(?! of\b))\b|^in the meantime\b|\bin the meantime[.!]?$/;
const TEMPORARY_FIX = /\b(temporary|temp|interim|short[- ]term) (fix|patch|workaround|hack|solution)\b|^temp(orary)?\s*(:|$)|\btemporary until\b/;
const TEMPORARILY_DONE = /\btemporarily (disabl|skip|remov|hard-?cod|comment|bypass|stub)\w*/;
const UNTIL_WE_FIX = /\buntil we (fix|migrate|refactor|clean|rewrite|replace|switch|upgrade|have time|get (to|around))\b/;
const REMOVE_ONCE_DONE = /\b(remove|delete|drop|revert) (this |it )?(once|when|after) (we|launch|the launch|release|the release)\b/;
const MONKEY_PATCH = /\bmonkey[- ]patch(ed)?\b/;
const EXCUSES_A_LINKED_WORKAROUND_MAY_USE = [FOR_NOW, TEMPORARY_FIX, TEMPORARILY_DONE, UNTIL_WE_FIX, REMOVE_ONCE_DONE, MONKEY_PATCH];

/** Names the rule when a comment announces open work or excuses a shortcut; a linked workaround for a bug in outside code may be time-bound. */
function openWorkRuleOf(commentText: string): string | null {
  const trimmed = commentText.trim();
  const text = normalizeCommentText(commentText);
  if (SHORTCUT_EXCUSES.some(pattern => pattern.test(text))) return 'excuses a shortcut';
  if (OPEN_WORK_MARKERS.some(pattern => pattern.test(text) || pattern.test(trimmed))) return 'todo in code';
  if (isLinkedUpstreamWorkaround(commentText)) return null;
  return EXCUSES_A_LINKED_WORKAROUND_MAY_USE.some(pattern => pattern.test(text)) ? 'excuses a shortcut' : null;
}

export { openWorkRuleOf };
