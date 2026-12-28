import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';

const skillFolder = path.join(import.meta.dirname, '..', 'skills', 'clean-code');
const readSkillFile = (...segments: string[]) => fs.readFileSync(path.join(skillFolder, ...segments), 'utf8').replaceAll('\r\n', '\n');

const [, linterSection] = readSkillFile('lint.md').split(/^## .*$/m);
const oxlintConfig: { rules: Record<string, unknown> } = JSON.parse(readSkillFile('configs', 'oxlintrc.json'));
const pythonConfig = readSkillFile('configs', 'ruff-and-mypy.toml');

const namesIn = (pattern: RegExp) => [...new Set([...linterSection.matchAll(pattern)].map(([, name]) => name))];

const oxlintRules = namesIn(/`((?:typescript|eslint|react|vitest)\/[\w-]+)`/g);
const ruffRules = namesIn(/`([A-Z]+\d{3,4})`/g);
const pythonSettings = namesIn(/`([\w-]+ = [^`]+)`/g);

test('lint.md names checks for both languages', () => {
  assert.ok(oxlintRules.length && ruffRules.length && pythonSettings.length);
});

for (const rule of oxlintRules) {
  test(`the oxlint config turns on ${rule}`, () => {
    assert.ok(rule in oxlintConfig.rules);
  });
}

for (const rule of ruffRules) {
  test(`the ruff config turns on ${rule}`, () => {
    assert.ok(pythonConfig.includes(`"${rule}"`));
  });
}

for (const setting of pythonSettings) {
  test(`the Python config sets ${setting}`, () => {
    assert.ok(pythonConfig.split('\n').includes(setting));
  });
}
