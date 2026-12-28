#!/usr/bin/env node
// Always exits 0, so a guard bug never blocks work. CLEAN_CODE_GUARD=off skips it, =comments runs comment checks only.

import path from 'path';
import { commentMarkerFor, docstringStyleFor, isTestFile } from '../checks/source-text.ts';
import { checksWalls, checksNames, editedPathOf, newContentOf, readExisting, readSourceFile } from './hook-input.ts';
import { findBadNames } from '../checks/names.ts';
import { findWalls } from '../checks/walls.ts';
import { findSwallowedErrors } from '../checks/errors.ts';
import { findOversized } from '../checks/sizes.ts';
import { findSlop, findDenseComments } from '../checks/comments.ts';
import { findDocstringOpenWork } from '../checks/docstring-open-work.ts';
import { findLongDocstrings, MAX_DOCSTRING_PROSE_LINES } from '../checks/docstrings.ts';
import { findLongComments } from '../checks/comment-length.ts';
import { findDocLinks } from '../checks/doc-links.ts';
import { findDocstringSections } from '../checks/docstring-sections.ts';
import { originRepoOf } from '../checks/origin-repo.ts';
import { checksEffects, findEffectMisuse } from '../checks/react-effects.ts';
import { findTextBooleans } from '../checks/text-booleans.ts';
import { checksTestShape, findTestShapeProblems } from '../checks/test-shape.ts';
import { checksQueries, findQueryMisuse } from '../checks/loop-queries.ts';
import { checksCaseChains, findCaseChains } from '../checks/case-chains.ts';
import { skillEventsOf, appendSkillEvent } from './track.ts';
import type { CommentMarker } from '../checks/source-text.ts';
import type { CodeHit } from '../checks/code-spans.ts';
import type { HookPayload, TextEdit, ToolInput } from './hook-input.ts';

type Snippet = { content: string, firstLine: number | null, lineAfter: string, editedFile: string };
type SnippetContext = { filePath: string, marker: CommentMarker, existingLines: Set<string>, existingContent: string };

const VIOLATION_CATEGORIES = ['comments', 'docstrings', 'names', 'walls', 'density', 'errors', 'comment length', 'doc links', 'docstring sections', 'effects', 'yes/no as text', 'tests', 'queries', 'case chains'] as const;
type ViolationCategory = typeof VIOLATION_CATEGORIES[number];
type Violations = Record<ViolationCategory, string[]>;

const MAX_SKILL_DENIALS = 3;
// A subagent can be spawned without the Skill tool, so it is asked once and then let through.
const MAX_SUBAGENT_SKILL_DENIALS = 1;
const SKILL_DENIAL = 'clean-code: the clean-code skill has not been invoked in this session. Invoke it with the ' +
  'Skill tool (skill: "clean-code-guard:clean-code"), then retry this write.';
const SUBAGENT_WITHOUT_SKILL_TOOL = ' If this agent has no Skill tool, retry the write unchanged.';

const MAX_HITS_SHOWN = 8;

const INSTRUCTIONS: Record<ViolationCategory, string> = {
  comments: 'Delete these comments, do not reword them to pass. A comment may only be: a one-line why that no ' +
    'name can carry, a workaround for a bug in outside code with the upstream link, a tool directive, or a ' +
    'one-sentence docstring stating a contract the signature cannot (units, invariants, throws, side effects). ' +
    'Commented-out code is deleted; git keeps it. A shortcut in our own code is fixed properly, never explained in a ' +
    'comment, and open work goes in the open-work doc, not in a TODO.',
  docstrings: 'Cut each docstring to one sentence that states only what the signature cannot: units, invariants, ' +
    'what it throws, side effects. Move the explanation into names and smaller functions, and a spec or ticket ' +
    'link into the commit or the decisions doc. Tags such as @throws and an @example do not count.',
  names: 'Rename each to what the value holds (subscriberRows, invoice, setUser, fetchSubscribers). A name ' +
    'imposed by an outside signature is renamed at the boundary: `const { data: subscriberRows } = useQuery(...)` ' +
    'or, in Python, `contract_fields = validated_data`. ' +
    'Do not swap in another shape word (payload, value, output, entry).',
  walls: 'Code reads in paragraphs of 1 to 6 statements. Insert one blank line at each phase boundary (reject ' +
    'input, gather, do the one thing, return) and before each new sub-step; when a run does more than one job, ' +
    'extract the sub-steps into named functions. Never a blank line after every statement.',
  density: 'Too many comments for the amount of code. Any comment that is not a why, an external-bug workaround ' +
    'with link, a tool directive, or a contract docstring is ' +
    'narration: move its meaning into a function or constant name, or delete it. Keep comments that name a ' +
    'bug, ticket, person, or constraint.',
  errors: 'These handlers drop the error, so a failure passes silently. Throw a typed error, log the operation, ' +
    'the record ids and the cause (never personal data or secrets), or add a comment on or above the handler ' +
    'saying why ignoring it is correct. A comment that only says the error is ignored is not a reason.',
  'comment length': 'A comment is one line that says why. Keep that line, move the rest into names or smaller ' +
    'functions, and put explanations, history and links in the commit, the pull request or the decisions doc. ' +
    'A Rust // SAFETY: note or a shell # Usage: header fits on one line or moves to the README or docs.',
  'doc links': 'Move each link to a spec, a ticket, a design doc or a docs file into the commit message, the pull ' +
    'request or the decisions doc. The link to an outside bug that a workaround waits on stays.',
  'docstring sections': 'Delete these sections: the type hints already carry the parameters and the return value. ' +
    'Keep one sentence of contract, and a Raises: or @throws line for what it throws.',
  effects: 'Read with the query library (useQuery) and write with its mutation hook (useMutation), never a request ' +
    'in an effect. Compute derived values in render and handle clicks in the event handler. Move a real sync with ' +
    'something outside React into a hook named for what it syncs, such as useWindowEvent, and call that hook.',
  'yes/no as text': 'Store a yes or no fact as a boolean, or a nullable boolean when "not asked yet" is a real ' +
    'answer, and show it as words only in the UI.',
  tests: 'Control the clock instead of waiting (vi.useFakeTimers, jest fake timers, freezegun or time-machine), or ' +
    'wait for the condition itself. Name each test for the behaviour it checks, such as ' +
    'test_refund_is_denied_after_three_attempts, never a number.',
  queries: 'Load related rows in one query with select_related or prefetch_related, write many rows with ' +
    'bulk_create, bulk_update or one update(), and count or test with count() and exists(). When a per-row save() ' +
    'is needed for signals or a custom save(), keep it and say why in a one-line comment.',
  'case chains': 'One value picks between these branches, so name every case and let the type checker report a ' +
    'forgotten one. When each case only maps to a constant, use a lookup (Record<Status, string> or a dict). ' +
    'Otherwise use a switch, or match(...).exhaustive() where the repo already has ts-pattern. In Python use match, ' +
    'with case _: assert_never(status) last when the value is an enum or a Literal.',
};

function editedSnippetOf({ old_string: replaced = '', new_string: content = '', replace_all: replacesAll = false }: TextEdit, fileBeforeEdit: string): Snippet {
  const offset = replaced ? fileBeforeEdit.indexOf(replaced) : -1;
  if (offset < 0) return { content, firstLine: null, lineAfter: '', editedFile: content };

  const textBefore = fileBeforeEdit.slice(0, offset);
  const textAfter = fileBeforeEdit.slice(offset + replaced.length);

  return {
    content,
    firstLine: textBefore.split('\n').length,
    lineAfter: textAfter.split('\n')[replaced.endsWith('\n') ? 0 : 1] ?? '',
    editedFile: textBefore + content + (replacesAll ? textAfter.replaceAll(replaced, () => content) : textAfter),
  };
}

function editedSnippetsOf(edits: TextEdit[], existingContent: string): Snippet[] {
  const snippets: Snippet[] = [];
  let fileBeforeEdit = existingContent;

  for (const edit of edits) {
    const snippet = editedSnippetOf(edit, fileBeforeEdit);
    snippets.push(snippet);
    if (snippet.firstLine !== null) fileBeforeEdit = snippet.editedFile;
  }
  return snippets;
}

function snippetsOf(toolName: string, toolInput: ToolInput, existingContent: string): Snippet[] {
  if (toolName === 'Edit') return editedSnippetsOf([toolInput], existingContent);
  if (toolName === 'MultiEdit') return editedSnippetsOf(toolInput.edits || [], existingContent);

  const firstLine = toolName === 'Write' ? 1 : null;
  return newContentOf(toolName, toolInput).map(content => ({ content, firstLine, lineAfter: '', editedFile: content }));
}

function lineLabel(snippet: Snippet, line: number): string {
  return snippet.firstLine ? `L${snippet.firstLine + line - 1}` : `snippet L${line}`;
}

function rangeLabel(snippet: Snippet, startLine: number, endLine: number): string {
  const prefix = snippet.firstLine ? '' : 'snippet ';
  const offset = snippet.firstLine ? snippet.firstLine - 1 : 0;
  return `${prefix}L${startLine + offset}-L${endLine + offset}`;
}

function existingContextOf(filePath: string, existingContent: string, marker: CommentMarker) {
  const existingLines = new Set(existingContent.split('\n').map(line => line.trim()).filter(Boolean));
  const existingBadNames = checksNames(filePath) ? findBadNames(existingContent, marker).map(hit => hit.name) : [];
  return { existingLines, existingNames: new Set(existingBadNames) };
}

function docstringContextOf(snippet: Snippet, existingLines: Set<string>) {
  const precedingLines = snippet.firstLine ? snippet.editedFile.split('\n').slice(0, snippet.firstLine - 1) : [];
  return { existingLines, isAtFileStart: snippet.firstLine === 1, precedingLines };
}

function caseChainLabels(snippet: Snippet, marker: CommentMarker, existingContent: string): string[] {
  const linePrefix = snippet.firstLine ? 'L' : 'snippet L';
  return findCaseChains(snippet.editedFile, marker, { existingContent }).map(hit => `${linePrefix}${hit.line}: ${hit.text}`);
}

function addPatternViolations(violations: Violations, snippet: Snippet, { filePath, marker, existingLines, existingContent }: SnippetContext): void {
  const labelled = (hits: CodeHit[]) => hits.map(hit => `${lineLabel(snippet, hit.line)}: ${hit.text}`);

  if (checksEffects(filePath)) violations.effects.push(...labelled(findEffectMisuse(snippet.content, { existingLines, isTest: isTestFile(filePath) })));
  violations['yes/no as text'].push(...labelled(findTextBooleans(snippet.content, marker, filePath, { existingLines })));
  if (checksTestShape(filePath, marker)) violations.tests.push(...labelled(findTestShapeProblems(snippet.content, marker, { existingLines, existingContent })));
  if (checksQueries(filePath)) violations.queries.push(...labelled(findQueryMisuse(snippet.content, { existingLines, existingContent })));
  if (checksCaseChains(filePath)) violations['case chains'].push(...caseChainLabels(snippet, marker, existingContent));
  violations['doc links'].push(...labelled(findDocLinks(snippet.content, marker, { existingLines, originRepo: originRepoOf(filePath) })));
  violations['comment length'].push(...findLongComments(snippet.content, filePath, { existingLines, lineAfterSnippet: snippet.lineAfter })
    .map(comment => `${lineLabel(snippet, comment.line)}: ${comment.textLineCount} lines`));
}

function findViolations(filePath: string, snippets: Snippet[], existingContent: string, { isCommentsOnly = false } = {}): Violations {
  const marker = commentMarkerFor(filePath);
  const violations: Violations = { comments: [], docstrings: [], names: [], walls: [], density: [], errors: [], 'comment length': [], 'doc links': [], 'docstring sections': [], effects: [], 'yes/no as text': [], tests: [], queries: [], 'case chains': [] };
  if (!marker) return violations;

  const { existingLines, existingNames } = existingContextOf(filePath, existingContent, marker);
  const isTest = isTestFile(filePath);
  const docstringStyle = docstringStyleFor(filePath);

  for (const snippet of snippets) {
    const docstringContext = docstringContextOf(snippet, existingLines);
    const docstringOpenWork = docstringStyle === 'python' ? findDocstringOpenWork(snippet.content, docstringContext) : [];
    for (const hit of [...findSlop(snippet.content, marker, snippet), ...docstringOpenWork]) {
      violations.comments.push(`${lineLabel(snippet, hit.line)} (${hit.rule}): ${hit.text}`);
    }
    if (isCommentsOnly) continue;

    if (checksNames(filePath)) {
      for (const hit of findBadNames(snippet.content, marker, { isTest, existingNames })) {
        violations.names.push(`${lineLabel(snippet, hit.line)} ${hit.name} (${hit.position})`);
      }
    }

    if (checksWalls(filePath, marker) && !isTest) {
      for (const wall of findWalls(snippet.content, marker, { existingLines })) {
        violations.walls.push(`${rangeLabel(snippet, wall.startLine, wall.endLine)}: ${wall.statementCount} statements with no blank line`);
      }
    }

    if (docstringStyle) {
      for (const docstring of findLongDocstrings(snippet.content, docstringStyle, docstringContext)) {
        violations.docstrings.push(`${lineLabel(snippet, docstring.line)}: ${docstring.proseLineCount} lines of prose (cap is ${MAX_DOCSTRING_PROSE_LINES})`);
      }
      for (const docstring of findDocstringSections(snippet.content, filePath, docstringContext)) {
        violations['docstring sections'].push(`${lineLabel(snippet, docstring.line)}: ${docstring.sections.join(', ')}`);
      }
    }

    for (const dense of findDenseComments(snippet.content, marker, { existingLines })) {
      violations.density.push(`${dense.commentCount} comments in ${dense.codeLineCount} code lines from ${lineLabel(snippet, dense.line)} (cap is ${dense.allowance})`);
    }

    for (const hit of findSwallowedErrors(snippet.content, marker, { existingLines })) {
      violations.errors.push(`${lineLabel(snippet, hit.line)}: ${hit.text}`);
    }

    addPatternViolations(violations, snippet, { filePath, marker, existingLines, existingContent });
  }
  return violations;
}

function denyReasonFor(filePath: string, violations: Violations): string | null {
  const presentCategories = VIOLATION_CATEGORIES.filter(category => violations[category].length);
  if (presentCategories.length === 0) return null;

  const sections = presentCategories.map(category => {
    const hits = violations[category];
    const shown = hits.slice(0, MAX_HITS_SHOWN).map(hit => `  ${hit}`).join('\n');
    const more = hits.length > MAX_HITS_SHOWN ? `\n  ...and ${hits.length - MAX_HITS_SHOWN} more` : '';
    return `[${category}]\n${shown}${more}\n${INSTRUCTIONS[category]}`;
  });

  return `clean-code: ${presentCategories.join(', ')} in ${path.basename(filePath)}:\n${sections.join('\n')}\nRetry the write.`;
}

/**
 * A subagent briefed at SubagentStart counts as activated; denials are capped per scope so a lost invocation record
 * never locks a scope out, and any failure reads as no denial.
 */
function skillDenialFor(payload: HookPayload): string | null {
  try {
    if (!payload.session_id) return null;

    const eventNames = skillEventsOf(payload);
    const isSubagent = Boolean(payload.agent_id);
    const denialCount = eventNames.filter(eventName => eventName === 'skillRequested').length;
    const denialLimit = isSubagent ? MAX_SUBAGENT_SKILL_DENIALS : MAX_SKILL_DENIALS;
    const isActivated = eventNames.includes('skillInvoked') || (isSubagent && eventNames.includes('briefInjected'));
    if (isActivated || denialCount >= denialLimit) return null;

    appendSkillEvent(payload, 'skillRequested');
    return isSubagent ? SKILL_DENIAL + SUBAGENT_WITHOUT_SKILL_TOOL : SKILL_DENIAL;
  } catch (error) {
    return null;
  }
}

function denyWrite(reason: string): void {
  process.stdout.write(JSON.stringify({
    hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason },
  }));
}

function guardToolCall(input: string): void {
  const guardMode = (process.env.CLEAN_CODE_GUARD || '').toLowerCase();
  if (guardMode === 'off') return;

  const payload: HookPayload = JSON.parse(input.replace(/^﻿/, ''));
  const toolInput = payload.tool_input || {};
  const filePath = editedPathOf(toolInput);
  if (!commentMarkerFor(filePath)) return;

  const isCommentsOnly = guardMode === 'comments';
  const skillDenial = isCommentsOnly ? null : skillDenialFor(payload);
  if (skillDenial) return denyWrite(skillDenial);

  const { content: existingContent, skipReason } = readExisting(filePath);
  if (skipReason !== null) {
    process.stdout.write(JSON.stringify({ systemMessage: `clean-code-guard did not check this write to ${filePath}: ${skipReason}` }));
    return;
  }

  const snippets = snippetsOf(payload.tool_name || '', toolInput, existingContent);
  const violations = findViolations(filePath, snippets, existingContent, { isCommentsOnly });
  const violationDenial = denyReasonFor(filePath, violations);
  if (violationDenial) denyWrite(violationDenial);
}

function scanFiles(filePaths: string[]): number {
  let violationCount = 0;

  const report = (filePath: string, category: string, hits: string[]) => {
    for (const hit of hits) console.log(`${filePath} [${category}] ${hit}`);
    violationCount += hits.length;
  };

  for (const filePath of filePaths) {
    const { content, skipReason } = readSourceFile(filePath);
    if (skipReason !== null) {
      report(filePath, 'not scanned', [skipReason]);
      continue;
    }

    const violations = findViolations(path.resolve(filePath), [{ content, firstLine: 1, lineAfter: '', editedFile: content }], '');
    for (const category of VIOLATION_CATEGORIES) report(filePath, category, violations[category]);

    const sizeHits = findOversized(path.resolve(filePath), content)
      .map(hit => `L${hit.line} ${hit.subject}: ${hit.lineCount} code lines (limit ${hit.limit})`);
    report(filePath, 'size', sizeHits);
  }
  return violationCount;
}

if (import.meta.main) {
  const scanFlagIndex = process.argv.indexOf('--scan');
  if (scanFlagIndex >= 0) {
    process.exit(scanFiles(process.argv.slice(scanFlagIndex + 1)) ? 1 : 0);
  }

  let input = '';
  process.stdin.on('data', chunk => { input += chunk; });
  process.stdin.on('end', () => {
    try { guardToolCall(input); } catch (error) { /* never block on a guard bug */ }
    process.exit(0);
  });
}

export { findViolations };
