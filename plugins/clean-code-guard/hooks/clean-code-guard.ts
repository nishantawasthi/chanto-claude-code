#!/usr/bin/env node
// Always exits 0: a bug in this guard must never block real work.
// Bypass for one session: CLEAN_CODE_GUARD=off claude. Comment checks only: CLEAN_CODE_GUARD=comments.

import path from 'path';
import { blankStringLiterals, commentMarkerFor, isTestFile, checksWalls, checksNames, newContentOf, readExisting } from './clean-code-shared.ts';
import { findBadNames } from './clean-code-names.ts';
import { findWalls } from './clean-code-walls.ts';
import { findSwallowedErrors } from './clean-code-errors.ts';
import { findOversized } from './clean-code-sizes.ts';
import { skillEventsOf, appendSkillEvent } from './clean-code-track.ts';
import type { CommentMarker, HookPayload, TextEdit, ToolInput } from './clean-code-shared.ts';

type SlopHit = { line: number, text: string, rule: string };
type CommentLine = { trimmed: string, commentText: string };
type CommentUnit = { firstLine: number, lines: CommentLine[] };
type DenseComments = { line: number, commentCount: number, codeLineCount: number, allowance: number };
type Snippet = { content: string, firstLine: number | null };

const VIOLATION_CATEGORIES = ['comments', 'names', 'walls', 'density', 'errors'] as const;
type ViolationCategory = typeof VIOLATION_CATEGORIES[number];
type Violations = Record<ViolationCategory, string[]>;

const MAX_SKILL_DENIALS = 3;
// A subagent can be spawned without the Skill tool, so it is asked once and then let through.
const MAX_SUBAGENT_SKILL_DENIALS = 1;
const SKILL_DENIAL = 'clean-code: the clean-code skill has not been invoked in this session. Invoke it with the ' +
  'Skill tool (skill: "clean-code-guard:clean-code"), then retry this write.';
const SUBAGENT_WITHOUT_SKILL_TOOL = ' If this agent has no Skill tool, retry the write unchanged.';

const MAX_HITS_SHOWN = 8;
const DENSITY_FLOOR_LINES = 40;
const CODE_LINES_PER_COMMENT = 20;

const ALLOW = [
  /^#!/,
  /\b(license|licence|copyright|spdx-license-identifier)\b/i,
  /\b(eslint|oxlint|prettier|biome|tslint|stylelint)[-:]/i,
  /@ts-(ignore|expect-error|nocheck|check)\b/,
  /\bnoqa\b|type:\s*ignore|\bpylint:|\bruff:|\bmypy:|\bflake8:|\bnosec\b|\bpragma\b|\bnolint\b/i,
  /\b(istanbul|c8|v8) ignore\b|\bcoverage:|\bfmt:\s*(off|on)\b|\brustfmt::skip\b|#\[/i,
  /https?:\/\/|\bRFC\s?\d+\b/,
  /\b(TODO|FIXME|HACK|XXX)\b\s*(\(\w[\w.@-]*\)|.*(#\d+|\b[A-Z][A-Z0-9]+-\d+\b|@\w+))/,
  /@(throws|deprecated|see|example|since|internal|remarks|template|typeparam|module|packageDocumentation)\b/,
];

const DENY: [string, RegExp][] = [
  ['changelog', /^(added|removed|updated|changed|fixed|refactored|moved|renamed|modified|improved|cleaned up|tweaked|per review|as requested|now uses?|no longer)(:|\s|$)|^new(:|$)/],
  ['banner', /^[=\-*#_~]{4,}/],
  ['banner', /^[-=*#~\s]*(section|imports?|exports?|types?|interfaces?|helpers?|utils?|utilities|constants?|handlers?|main|end of\b.*|start of\b.*|begin|end|setup|teardown|config(uration)?|state|props|methods|public|private|api|logic|variables|functions)[-=*#~\s]*$/],
  ['step marker', /^step\s*\d/],
  ['step marker', /^\d+[.)]\s/],
  ['placeholder', /\.\.\.\s*(rest|remaining|existing|other|more|etc)\b/],
  ['placeholder', /^(existing|unchanged|same as (before|above)|your code here|placeholder|implementation goes here|implement(ation)? here|rest of (the )?(code|file|function|logic)|remaining (code|logic))\b/],
  ['placeholder', /^\.\.\.$/],
  ['ownerless todo', /^@?(todo|fixme|hack|xxx)\b/],
  ['narration', /^(loop|iterate|check|fetch|get|set|call|return|create|initiali[sz]e|init|import|define|declare|parse|convert|compute|calculate|handle|process|validate|render|build|assign|store|save|load|read|write|print|log|send|open|close|start|run|execute|extract|filter|map|sort|find|increment|decrement|update|add|remove|delete|insert|append|push|pop|wait|sleep|retry|throw|catch|try|make|use|apply|format|clean|reset|clear|then|else|otherwise)(s|es|ing|ed)?\s+((through|over|across|to|from|into|out)\s+)?(the|a|an|all|each|every|this|our|user|users|data|result|results|value|values|item|items|list|array|response|request|error|errors|file|files|input|output|config|state|element|elements|key|keys|record|records|row|rows|id|ids|token|tokens|it|them|up|for|until|again|if|on)\b/],
  ['narration', /^(here |now |first |then |next |finally |so )?(we|let'?s|i|you)\s+(need|will|can|should|have|are|use|just|then|'ll|want|must|do|don'?t|start|create|call|check|loop|iterate|get|set|fetch|return|also|simply|only|try)\b/],
  ['narration', /^(this|the following|the above|below) (function|method|class|file|module|component|hook|variable|constant|block|loop|line|code|helper|util)\b/],
  ['narration', /^(helper|utility) (function|method|class|to)\b/],
];

const PUNCTUATION_ONLY = /^[{}()[\];,\s]+$/;
const SCRIPT_CODE_SHAPE = /^(?:(?:const|let|var)\s+[\w$[{]|(?:return|throw|await|yield)\b.*[;)]\s*$|(?:import|export)\s+(?:[{*]|.*\bfrom\b)|function\s*\*?\s*[\w$]*\s*\(|(?:if|for|while|switch|catch)\s*\(.*\)\s*\{?\s*$|class\s+[A-Z]\w*.*\{\s*$|(?:console|this|window|document|process)\.\w+|\}\s*(?:else|catch|finally)\b|[\w$.]+\s*=\s*[^=\s].*;\s*$|[\w$.]+\(.*\);?\s*$|<\/?[A-Z]\w*[\s>/])/;
const PYTHON_CODE_SHAPE = /^(?:(?:def|class)\s+\w+.*:\s*$|for\s+\w+(?:\s*,\s*\w+)*\s+in\s+.+:\s*$|(?:if|elif|while)\s+[^:]*[=<>!()[\].][^:]*:\s*$|else:\s*$|import\s+[\w.]+\s*$|from\s+[\w.]+\s+import\b|(?:return|raise|yield)\s+.*[)\]]\s*$|print\(|(?:self|cls)\.\w+|\w+(?:\.\w+)*\s*=\s*(?:[\w.]+\(|[[{'"]|\d+\s*$|[\w.]+\s*$)|\w+(?:\.\w+)*\(.*\)\s*$)/;
const CODE_SHAPE_BY_MARKER: Partial<Record<CommentMarker, RegExp>> = { '//': SCRIPT_CODE_SHAPE, '#': PYTHON_CODE_SHAPE };

const COMMENT_LINE_START: Record<CommentMarker, RegExp> = { '//': /^(\/\/|\/\*|\*|\{\/\*)/, '#': /^(#|"""|''')/, '--': /^--/ };

const STOP_WORDS = new Set(['the', 'a', 'an', 'this', 'that', 'of', 'to', 'for', 'by', 'and', 'or', 'with',
  'from', 'in', 'on', 'is', 'are', 'it', 'its', 'as', 'at', 'be', 'if', 'we', 'our', 'into', 'then',
  'return', 'returns', 'get', 'gets', 'set', 'sets', 'value', 'function', 'method', 'param', 'params',
  'given', 'using', 'new', 'current']);

const INSTRUCTIONS: Record<ViolationCategory, string> = {
  comments: 'Delete these comments, do not reword them to pass. A comment may only be: a why (business or legal ' +
    'constraint, non-obvious tradeoff), a workaround for a named external bug with link, a spec or ticket ' +
    'reference, a tool directive, or a docstring stating a contract the signature cannot ' +
    '(units, invariants, throws, side effects). Commented-out code is deleted; git keeps it.',
  names: 'Rename each to what the value holds (subscriberRows, invoice, setUser, fetchSubscribers). A name ' +
    'imposed by an outside signature is renamed at the boundary: `const { data: subscriberRows } = useQuery(...)` ' +
    'or, in Python, `contract_fields = validated_data`. ' +
    'Do not swap in another shape word (payload, value, output, entry).',
  walls: 'Code reads in paragraphs of 1 to 6 statements. Insert one blank line at each phase boundary (reject ' +
    'input, gather, do the one thing, return) and before each new sub-step; when a run does more than one job, ' +
    'extract the sub-steps into named functions. Never a blank line after every statement.',
  density: 'Too many comments for the amount of code. Any comment that is not a why, an external-bug workaround ' +
    'with link, a spec or ticket reference, a tool directive, or a contract docstring is ' +
    'narration: move its meaning into a function or constant name, or delete it. Keep comments that name a ' +
    'bug, ticket, person, or constraint.',
  errors: 'These handlers drop the error, so a failure passes silently. Throw a typed error, log the operation, ' +
    'the record ids and the cause (never personal data or secrets), or add a comment on or above the handler ' +
    'saying why ignoring it is correct. A comment that only says the error is ignored is not a reason.',
};

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function commentTextOf(line: string, marker: CommentMarker): string | null {
  const trimmed = line.trim();
  const escaped = escapeRegex(marker);
  const leadingMatch = trimmed.match(new RegExp('^' + escaped + '[/!]?\\s?(.*)$'));
  if (leadingMatch) return leadingMatch[1];

  if (marker === '//') {
    const jsxMatch = trimmed.match(/^\{\/\*\s?(.*?)\s*\*\/\}$/);
    if (jsxMatch) return jsxMatch[1];
    const blockMatch = trimmed.match(/^(\/\*\*?|\*\/?|\*)\s?(.*?)(\*\/)?$/);
    if (blockMatch && !/^\*\/$/.test(trimmed)) return blockMatch[2];
  }

  if (marker === '#') {
    const docstringMatch = trimmed.match(/^[rRuUbB]?("""|''')\s?(.*?)(?:"""|''')?$/);
    if (docstringMatch) return docstringMatch[2];
  }

  const trailingMatch = line.match(new RegExp('\\s' + escaped + '\\s+(.*)$'));
  return trailingMatch ? trailingMatch[1] : null;
}

function normalize(text: string): string {
  return text.replace(/^[\s*\/!#\-=~>|:]+/, '').trim().toLowerCase();
}

function isAllowed(commentText: string, line: string): boolean {
  return ALLOW.some(pattern => pattern.test(commentText) || pattern.test(line));
}

function identifierTokens(codeLine: string): Set<string> {
  const tokens = new Set<string>();
  for (const identifier of codeLine.match(/[A-Za-z_$][A-Za-z0-9_$]*/g) || []) {
    for (const part of identifier.split(/[_$]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])/)) {
      if (part) tokens.add(part.toLowerCase().replace(/s$/, ''));
    }
  }
  return tokens;
}

function echoesNextCode(commentText: string, nextCodeLine: string | undefined): boolean {
  if (!nextCodeLine) return false;

  const words = [...new Set<string>(commentText.toLowerCase().replace(/@\w+/g, ' ').match(/[a-z][a-z0-9]*/g) || [])]
    .filter(word => !STOP_WORDS.has(word))
    .map(word => word.replace(/s$/, ''));
  if (words.length < 2) return false;

  const tokens = identifierTokens(nextCodeLine);
  return words.every(word => tokens.has(word));
}

function looksLikeCommentedOutCode(commentText: string, marker: CommentMarker): boolean {
  const trimmed = commentText.trim();
  if (trimmed.startsWith('@')) return false;
  if (PUNCTUATION_ONLY.test(trimmed)) return true;

  const codeShape = CODE_SHAPE_BY_MARKER[marker];
  return codeShape !== undefined && codeShape.test(trimmed);
}

function nextCodeLineAfter(lines: string[], index: number, marker: CommentMarker): string | undefined {
  let next = index + 1;
  while (next < lines.length && (lines[next].trim() === '' || commentTextOf(lines[next], marker) !== null)) next++;
  return lines[next];
}

function findSlop(content: string, marker: CommentMarker): SlopHit[] {
  const originalLines = content.split('\n');
  const lines = blankStringLiterals(content, marker).split('\n');
  const hits: SlopHit[] = [];
  let isInsideExample = false;
  let isInsideFence = false;
  let isInsideDoctest = false;

  for (const [index, line] of lines.entries()) {
    const raw = commentTextOf(line, marker);
    if (raw === null) {
      isInsideExample = false;
      continue;
    }

    const rawTrimmed = raw.trim();
    if (/^@example\b/.test(rawTrimmed)) isInsideExample = true;
    else if (/^@\w+/.test(rawTrimmed) || line.includes('*/')) isInsideExample = false;
    if (rawTrimmed.startsWith('```')) isInsideFence = !isInsideFence;
    isInsideDoctest = rawTrimmed.startsWith('>>>') || (isInsideDoctest && rawTrimmed.startsWith('...'));
    if (isAllowed(raw, line)) continue;

    const text = normalize(raw);
    if (!text && !/^[=\-*#_~]{4,}/.test(rawTrimmed)) continue;

    const rule = DENY.find(([, pattern]) => pattern.test(text) || pattern.test(rawTrimmed));
    const isExampleCode = isInsideExample || isInsideFence || isInsideDoctest;
    let ruleName = rule && rule[0];
    if (!ruleName && !isExampleCode && looksLikeCommentedOutCode(raw, marker)) ruleName = 'commented-out code';
    if (!ruleName && echoesNextCode(text, nextCodeLineAfter(lines, index, marker))) ruleName = 'restates the code below it';
    if (ruleName) hits.push({ line: index + 1, text: originalLines[index].trim(), rule: ruleName });
  }
  return hits;
}

function commentUnitsOf(lines: string[], marker: CommentMarker): { units: CommentUnit[], codeLineCount: number } {
  const units: CommentUnit[] = [];
  let currentBlock: CommentUnit | null = null;
  let codeLineCount = 0;

  for (const [index, line] of lines.entries()) {
    const trimmed = line.trim();
    const commentText = trimmed === '' ? null : commentTextOf(line, marker);
    const isCommentOnly = commentText !== null && COMMENT_LINE_START[marker].test(trimmed);

    if (isCommentOnly) {
      if (!currentBlock) units.push(currentBlock = { firstLine: index + 1, lines: [] });
      currentBlock.lines.push({ trimmed, commentText });
      continue;
    }

    currentBlock = null;
    if (trimmed === '') continue;
    codeLineCount++;
    if (commentText !== null) units.push({ firstLine: index + 1, lines: [{ trimmed, commentText }] });
  }
  return { units, codeLineCount };
}

/**
 * Reports one hit when a snippet of at least DENSITY_FLOOR_LINES code lines carries more than one comment per
 * CODE_LINES_PER_COMMENT lines. Allowlisted comments, docstrings, and comments that predate the write do not count.
 */
function findDenseComments(content: string, marker: CommentMarker, { existingLines = new Set<string>() } = {}): DenseComments[] {
  if ((process.env.CLEAN_CODE_DENSITY || '').toLowerCase() === 'off') return [];

  const { units, codeLineCount } = commentUnitsOf(blankStringLiterals(content, marker).split('\n'), marker);
  if (codeLineCount < DENSITY_FLOOR_LINES) return [];

  const countedUnits = units.filter(unit => {
    const isDocstring = /^(\/\*\*|"""|''')/.test(unit.lines[0].trimmed);
    const hasAllowedLine = unit.lines.some(({ trimmed, commentText }) => isAllowed(commentText, trimmed));
    const isPreexisting = unit.lines.every(({ trimmed }) => existingLines.has(trimmed));
    return !isDocstring && !hasAllowedLine && !isPreexisting;
  });

  const allowance = Math.floor(codeLineCount / CODE_LINES_PER_COMMENT);
  if (countedUnits.length <= allowance) return [];
  return [{ line: countedUnits[0].firstLine, commentCount: countedUnits.length, codeLineCount, allowance }];
}

function firstLineOf(existingContent: string, oldString?: string): number | null {
  const offset = oldString ? existingContent.indexOf(oldString) : -1;
  return offset < 0 ? null : existingContent.slice(0, offset).split('\n').length;
}

function snippetsOf(toolName: string, toolInput: ToolInput, existingContent: string): Snippet[] {
  if (toolName === 'Edit' || toolName === 'MultiEdit') {
    const edits: TextEdit[] = toolName === 'Edit' ? [toolInput] : toolInput.edits || [];
    return edits.map(edit => ({ content: edit.new_string || '', firstLine: firstLineOf(existingContent, edit.old_string) }));
  }

  const firstLine = toolName === 'Write' ? 1 : null;
  return newContentOf(toolName, toolInput).map(content => ({ content, firstLine }));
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

function findViolations(filePath: string, snippets: Snippet[], existingContent: string, { isCommentsOnly = false } = {}): Violations {
  const marker = commentMarkerFor(filePath);
  const violations: Violations = { comments: [], names: [], walls: [], density: [], errors: [] };
  if (!marker) return violations;

  const { existingLines, existingNames } = existingContextOf(filePath, existingContent, marker);
  const isTest = isTestFile(filePath);

  for (const snippet of snippets) {
    for (const hit of findSlop(snippet.content, marker)) {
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

    for (const dense of findDenseComments(snippet.content, marker, { existingLines })) {
      violations.density.push(`${dense.commentCount} comments in ${dense.codeLineCount} code lines from ${lineLabel(snippet, dense.line)} (cap is ${dense.allowance})`);
    }

    for (const hit of findSwallowedErrors(snippet.content, marker, { existingLines })) {
      violations.errors.push(`${lineLabel(snippet, hit.line)}: ${hit.text}`);
    }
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
 * The denial for a code write made before the clean-code skill was invoked in this agent scope, or null.
 * A subagent that received the brief at SubagentStart counts as activated; the main agent must invoke the skill.
 * Each denial is recorded before it is returned and denials are capped per scope, so a scope whose invocation
 * never gets recorded is not locked out. Any failure reads as "no denial".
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

function guardToolCall(input: string): void {
  const guardMode = (process.env.CLEAN_CODE_GUARD || '').toLowerCase();
  if (guardMode === 'off') return;

  const payload: HookPayload = JSON.parse(input.replace(/^﻿/, ''));
  const toolInput = payload.tool_input || {};
  const filePath = toolInput.file_path || toolInput.notebook_path || toolInput.path || '';
  if (!commentMarkerFor(filePath)) return;

  const isCommentsOnly = guardMode === 'comments';
  const existingContent = readExisting(filePath);
  const snippets = snippetsOf(payload.tool_name || '', toolInput, existingContent);
  const violations = findViolations(filePath, snippets, existingContent, { isCommentsOnly });
  const reason = (!isCommentsOnly && skillDenialFor(payload)) || denyReasonFor(filePath, violations);
  if (!reason) return;

  process.stdout.write(JSON.stringify({
    hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason },
  }));
}

function scanFiles(filePaths: string[]): number {
  let violationCount = 0;

  const report = (filePath: string, category: string, hits: string[]) => {
    for (const hit of hits) console.log(`${filePath} [${category}] ${hit}`);
    violationCount += hits.length;
  };

  for (const filePath of filePaths) {
    const content = readExisting(filePath);
    const violations = findViolations(path.resolve(filePath), [{ content, firstLine: 1 }], '');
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

export { findSlop, findDenseComments, findViolations, commentMarkerFor };
