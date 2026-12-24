import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findSlop } from './comments.ts';
import { findDocstringOpenWork } from './docstring-open-work.ts';
import type { CommentMarker } from './source-text.ts';

const VITE_ISSUE = 'https://github.com/vitejs/vite/issues/123';

function openWorkRulesOf(content: string, marker: CommentMarker): string[] {
  return findSlop(content, marker).map(({ rule }) => rule);
}

const DENIED_COMMENTS: [rule: string, marker: CommentMarker, content: string][] = [
  ['todo in code', '//', 'f(); //TODO x'],
  ['todo in code', '//', 'f();//TODO x'],
  ['todo in code', '#', 'x = 1  #TODO x'],
  ['todo in code', '--', 'SELECT 1 --TODO x'],
  ['todo in code', '//', '// TO DO: x'],
  ['todo in code', '//', '// to-do: x'],
  ['todo in code', '//', '// TBD'],
  ['todo in code', '//', '// WIP'],
  ['todo in code', '//', '// WIP: the second page'],
  ['todo in code', '//', '// FIX: x'],
  ['todo in code', '//', '// Hack around the login redirect'],
  ['todo in code', '//', '// TODO: markers need a colour'],
  ['todo in code', '//', 'f(); // also TODO: list the edge cases'],
  ['todo in code', '//', '// eslint-disable-next-line no-console -- the TODO status is wrong, TODO remove'],
  ['excuses a shortcut', '//', '// BUG: x'],
  ['excuses a shortcut', '//', '// a hack to pass the demo'],
  ['excuses a shortcut', '//', '// A stopgap until the new API ships'],
  ['excuses a shortcut', '//', '// Until we have time, skip the check'],
  ['excuses a shortcut', '//', '// Drop it once we migrate'],
  ['excuses a shortcut', '//', '// Temp patch, breaks on empty carts'],
  ['excuses a shortcut', '//', '// 暫定対応'],
  ['excuses a shortcut', '//', '// とりあえず空配列を返す'],
  ['excuses a shortcut', '#', '# 一時的な回避策'],
  ['excuses a shortcut', '//', '// 後で直す'],
  ['excuses a shortcut', '//', '// 一旦これで進める'],
  ['excuses a shortcut', '//', '// Workaround for a Safari bug, remove once we upgrade:\n// the new client fixes it'],
  ['excuses a shortcut', '//', `run(); // for now\nretry(); // Workaround for a Vite bug, ${VITE_ISSUE}`],
];

for (const [rule, marker, content] of DENIED_COMMENTS) {
  test(`denies ${JSON.stringify(content)}`, () => assert.deepEqual(openWorkRulesOf(content, marker), [rule]));
}

const ALLOWED_COMMENTS: [marker: CommentMarker, content: string][] = [
  ['//', '// The rate is 8% for now, by law until April 2027'],
  ['//', '// Three wrong codes in a row count as a hack attempt'],
  ['//', '// Not a hack: the bank rounds half down'],
  ['//', '// Polls until we have time left for one more upload'],
  ['//', '// Drop it once we hit the quota'],
  ['//', '// Temp patch file from git format-patch'],
  ['//', '// The stopgap insurance period ends on the visa date'],
  ['//', '// Hack Club requires the header'],
  ['//', '// Matches TODO: and FIXME: markers in user files'],
  ['//', '// Temp: body temperature in Celsius'],
  ['//', '// WIP limits come from the team, one per column'],
  ['//', '// eslint-disable-next-line no-restricted-syntax -- the TODO status is a domain value'],
  ['//', '// 一旦停止の標識は別のコードを使う'],
  ['//', '// 暫定税率は法律で決まっている'],
  ['//', '// ユーザーは後で修正できる'],
  ['//', "const homepage = 'https://example.com/todo';"],
  ['//', `// Workaround for a Safari bug, remove once we upgrade:\n// ${VITE_ISSUE}`],
  ['//', `// Workaround for a Vite bug that drops the header,\n// remove once we upgrade past the release in\n// ${VITE_ISSUE}`],
  ['//', `/*\n * Temporary workaround for a Vite bug,\n * ${VITE_ISSUE}\n */`],
  ['#', `# Workaround for a driver bug, for now:\n# ${VITE_ISSUE}`],
  ['--', `-- Workaround for a driver bug, for now:\n-- ${VITE_ISSUE}`],
  ['//', `// Viteの不具合の一時的な回避策 ${VITE_ISSUE}`],
];

for (const [marker, content] of ALLOWED_COMMENTS) {
  test(`allows ${JSON.stringify(content)}`, () => assert.deepEqual(openWorkRulesOf(content, marker), []));
}

const DOCSTRINGS: [label: string, bodyLines: string[], rules: string[]][] = [
  ['allows a marker in a string of an example', ['Example:', '    find_markers("TODO: ship")'], []],
  ['allows a marker in a string of a literal block', ['Call it with a comment::', '', '    find_markers("TODO: ship")'], []],
  ['denies a marker that stands under an example header', ['Example:', '    TODO: write one'], ['todo in code']],
  ['denies a marker after the example ends', ['Example:', '    find_markers(text)', 'TODO: page the rows'], ['todo in code']],
  ['allows a wrapped workaround with its link', ['Temporary workaround for a driver bug,', VITE_ISSUE], []],
];

for (const [label, bodyLines, rules] of DOCSTRINGS) {
  test(`docstring: ${label}`, () => {
    const content = ['def find_markers(text):', '    """Finds markers.', '', ...bodyLines.map(line => `    ${line}`), '    """', '    return []'].join('\n');
    assert.deepEqual(findDocstringOpenWork(content, {}).map(({ rule }) => rule), rules);
  });
}
