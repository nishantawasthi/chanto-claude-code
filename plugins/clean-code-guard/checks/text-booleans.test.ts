import test from 'node:test';
import assert from 'node:assert';
import { findTextBooleans } from './text-booleans.ts';
import { denialFor } from '../hooks/guard-denial.ts';
import type { CommentMarker } from './source-text.ts';

const MARKER_BY_FILE: Record<string, CommentMarker> = { 'src/answer.ts': '//', 'app/models.py': '#', 'db/schema.sql': '--' };

const hitLinesOf = (filePath: string, content: string) => findTextBooleans(content, MARKER_BY_FILE[filePath], filePath).map(hit => hit.line);

const textBooleans = [
  ['union', 'src/answer.ts', "type Answer = 'yes' | 'no';"],
  ['tuple', 'src/answer.ts', "const ANSWERS = ['y', 'n'] as const;"],
  ['zod enum', 'src/answer.ts', "const answer = z.enum(['true', 'false']);"],
  ['japanese yes and no', 'src/answer.ts', "const ANSWERS = ['はい', 'いいえ'];"],
  ['japanese present and absent', 'src/answer.ts', "const ANSWERS = ['あり', 'なし'];"],
  ['kanji present and absent', 'src/answer.ts', "const ANSWERS = ['有', '無'];"],
  ['python literal', 'app/models.py', "Answer = Literal['on', 'off']"],
  ['django choices', 'app/models.py', "ANSWER_CHOICES = (\n    ('yes', 'Yes'),\n    ('no', 'No'),\n)"],
  ['django choices storing letters', 'app/models.py', "ANSWER_CHOICES = [('Y', 'Yes'), ('N', 'No')]"],
  ['text choices class', 'app/models.py', "class Answer(models.TextChoices):\n    YES = 'yes', 'Yes'\n    NO = 'no', 'No'"],
  ['integer choices class', 'app/models.py', 'class Answer(models.IntegerChoices):\n    YES = 1\n    NO = 0'],
  ['sql check', 'db/schema.sql', "ALTER TABLE survey ADD CHECK (answer IN ('yes', 'no'));"],
  ['sql enum', 'db/schema.sql', "ALTER TABLE survey ADD answer ENUM('Y', 'N');"],
  ['sql in a python string', 'app/models.py', 'cursor.execute("SELECT id FROM survey WHERE answer IN (\'yes\', \'no\')")'],
];

for (const [shape, filePath, content] of textBooleans) {
  test(`flags yes and no stored as text: ${shape}`, () => {
    assert.deepStrictEqual(hitLinesOf(filePath, content), [1]);
  });
}

test('flags a union written with leading pipes from its first member', () => {
  assert.deepStrictEqual(hitLinesOf('src/answer.ts', "type Answer =\n  | 'Yes'\n  | 'No';"), [2]);
});

const allowedLiterals = [
  ['a third value', 'src/answer.ts', "type Answer = 'yes' | 'no' | 'unknown';"],
  ['a union with another type', 'src/answer.ts', "type Reply = Answer | 'yes' | 'no';"],
  ['a single literal compared in code', 'src/answer.ts', "const isAccepted = answer === 'yes';"],
  ['call arguments', 'src/answer.ts', "const label = text.replace('yes', 'no') + t('on', 'off');"],
  ['a membership test in script', 'src/answer.ts', "const isAnswer = ['yes', 'no'].includes(reply);"],
  ['a membership test in python', 'app/models.py', "if reply.lower() in ('y', 'n'):\n    confirm()"],
  ['choices storing other values', 'app/models.py', "DECISION_CHOICES = (('approved', 'Yes'), ('rejected', 'No'))"],
  ['a choices class with a third member', 'app/models.py', "class Answer(models.TextChoices):\n    YES = 'yes'\n    NO = 'no'\n    UNSURE = 'unsure'"],
  ['literals inside one string', 'src/answer.ts', 'const example = "type Answer = \'yes\' | \'no\'";'],
  ['literals in a comment', 'src/answer.ts', "const isAccepted = Boolean(answer); // was 'yes' | 'no'"],
  ['sql with a third value', 'db/schema.sql', "ALTER TABLE survey ADD CHECK (answer IN ('yes', 'no', 'unsure'));"],
];

for (const [shape, filePath, content] of allowedLiterals) {
  test(`allows ${shape}`, () => {
    assert.deepStrictEqual(hitLinesOf(filePath, content), []);
  });
}

test('reads sql inside strings outside test files only', () => {
  const content = 'cursor.execute("SELECT id FROM survey WHERE answer IN (\'yes\', \'no\')")';
  assert.deepStrictEqual(findTextBooleans(content, '#', 'tests/test_survey.py'), []);
});

test('skips a group whose lines were already in the file', () => {
  const content = "type Answer = 'yes' | 'no';";
  assert.deepStrictEqual(findTextBooleans(content, '//', 'src/answer.ts', { existingLines: new Set([content]) }), []);
});

test('the guard denies yes and no stored as text under [yes/no as text]', () => {
  const reason = denialFor('src/answer.ts', "type Answer = 'yes' | 'no';");
  assert.match(reason ?? '', /\[yes\/no as text\][\s\S]*boolean/);
});
