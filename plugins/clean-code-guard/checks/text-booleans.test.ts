import test from 'node:test';
import assert from 'node:assert';
import { findTextBooleans } from './text-booleans.ts';
import { denialFor } from '../hooks/guard-denial.ts';
import type { CommentMarker } from './source-text.ts';

const MARKER_BY_FILE: Record<string, CommentMarker> = { 'src/answer.ts': '//', 'app/models.py': '#', 'app/test_models.py': '#', 'db/schema.sql': '--' };

const hitLinesOf = (filePath: string, content: string) => findTextBooleans(content, MARKER_BY_FILE[filePath], filePath).map(hit => hit.line);

const textBooleans = [
  ['django choices', 'app/models.py', "ANSWER_CHOICES = (\n    ('yes', 'Yes'),\n    ('no', 'No'),\n)"],
  ['django choices storing letters', 'app/models.py', "ANSWER_CHOICES = [('Y', 'Yes'), ('N', 'No')]"],
  ['django choices storing japanese words', 'app/models.py', "ANSWER_CHOICES = [('はい', 'Yes'), ('いいえ', 'No')]"],
  ['django choices argument with plain values', 'app/models.py', "answer = models.CharField(max_length=3, choices=['yes', 'no'])"],
  ['django choices argument with pairs', 'app/models.py', "answer = models.CharField(max_length=3, choices=[('on', 'On'), ('off', 'Off')])"],
  ['text choices class', 'app/models.py', "class Answer(models.TextChoices):\n    YES = 'yes', 'Yes'\n    NO = 'no', 'No'"],
  ['family consulted choices class', 'app/models.py', "class FamilyConsulted(models.TextChoices):\n    YES = 'yes', 'Yes'\n    NO = 'no', 'No'"],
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

const allowedLiterals = [
  ['a typescript union', 'src/answer.ts', "type Answer = 'yes' | 'no';"],
  ['a typescript list', 'src/answer.ts', "const SWITCH_FILTERS = ['on', 'off'] as const;"],
  ['a zod enum', 'src/answer.ts', "const answer = z.enum(['yes', 'no']);"],
  ['a typescript list of display labels', 'src/answer.ts', "const ANSWER_LABELS = ['Yes', 'No'];"],
  ['an aria union', 'src/answer.ts', "type Props = { 'aria-hidden'?: 'true' | 'false' };"],
  ['a python module constant', 'app/models.py', 'YES_OR_NO = ("Yes", "No")'],
  ['a python literal type', 'app/models.py', "Answer = Literal['on', 'off']"],
  ['a click choice', 'app/models.py', '@click.option("--confirm", type=click.Choice(["yes", "no"]))\ndef run(confirm):\n    pass'],
  ['a python parametrize', 'app/models.py', '@pytest.mark.parametrize("flag", ["true", "false"])\ndef check(flag):\n    pass'],
  ['a membership test in python', 'app/models.py', "if reply.lower() in ('y', 'n'):\n    confirm()"],
  ['a choices class with a third member', 'app/models.py', "class Answer(models.TextChoices):\n    YES = 'yes'\n    NO = 'no'\n    UNSURE = 'unsure'"],
  ['choices storing other values', 'app/models.py', "DECISION_CHOICES = (('approved', 'Yes'), ('rejected', 'No'))"],
  ['a choices argument with a third value', 'app/models.py', "answer = models.CharField(choices=['yes', 'no', 'unsure'])"],
  ['sql with a third value', 'db/schema.sql', "ALTER TABLE survey ADD CHECK (answer IN ('yes', 'no', 'unsure'));"],
  ['a choices class named in a string', 'app/models.py', 'EXAMPLE = "class Answer(models.TextChoices): YES = 1"'],
  ['a sql list in a comment', 'db/schema.sql', "-- was CHECK (answer IN ('yes', 'no'))\nALTER TABLE survey ADD answer BOOLEAN;"],
  ['a choices argument in a comment', 'app/models.py', "# was choices=['yes', 'no']\nanswer = models.BooleanField()"],
];

for (const [shape, filePath, content] of allowedLiterals) {
  test(`allows ${shape}`, () => {
    assert.deepStrictEqual(hitLinesOf(filePath, content), []);
  });
}

test('skips test files whatever they hold', () => {
  const content = "class Answer(models.TextChoices):\n    YES = 'yes'\n    NO = 'no'";
  assert.deepStrictEqual(hitLinesOf('app/test_models.py', content), []);
});

test('reads sql inside strings outside test files only', () => {
  const content = 'cursor.execute("SELECT id FROM survey WHERE answer IN (\'yes\', \'no\')")';
  assert.deepStrictEqual(findTextBooleans(content, '#', 'tests/test_survey.py'), []);
});

test('skips a group whose lines were already in the file', () => {
  const content = "ANSWER_CHOICES = [('Y', 'Yes'), ('N', 'No')]";
  assert.deepStrictEqual(findTextBooleans(content, '#', 'app/models.py', { existingLines: new Set([content]) }), []);
});

test('the guard denies yes and no stored as text under [yes/no as text]', () => {
  const reason = denialFor('app/models.py', "class Answer(models.TextChoices):\n    YES = 'yes'\n    NO = 'no'");
  assert.match(reason ?? '', /\[yes\/no as text\][\s\S]*boolean/);
});
