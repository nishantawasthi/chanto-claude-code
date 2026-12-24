import test from 'node:test';
import assert from 'node:assert';
import { findSlop } from './comments.ts';

test('a comment marker inside a sql string is not a comment', () => {
  assert.deepStrictEqual(findSlop("INSERT INTO notes VALUES ('call back -- TODO ask for the form');", '--'), []);
});

const dashComments = [
  ['a sql string', "SELECT 'a' AS label; -- TODO rename"],
  ['a sql string with a prefix', "SELECT N'a -- b' AS label; -- TODO rename"],
  ['a haskell name ending in a prime', "total' = 1 -- TODO it's rounded"],
];

for (const [place, content] of dashComments) {
  test(`a comment after ${place} is still read`, () => {
    assert.deepStrictEqual(findSlop(content, '--').map(hit => hit.rule), ['todo in code']);
  });
}
