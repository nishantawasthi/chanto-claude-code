import test, { after } from 'node:test';
import assert from 'node:assert';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { originRepoOf } from './origin-repo.ts';

const scratchDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'clean-code-guard-origin-'));
after(() => fs.rmSync(scratchDirectory, { recursive: true, force: true }));

function gitConfigWith(originUrl: string): string {
  return `[core]\n\tbare = false\n[remote "upstream"]\n\turl = git@github.com:other/fork.git\n[remote "origin"]\n\turl = ${originUrl}\n\tfetch = +refs/heads/*:refs/remotes/origin/*\n`;
}

function repoWith(name: string, originUrl: string): string {
  const repoFolder = path.join(scratchDirectory, name);
  fs.mkdirSync(path.join(repoFolder, '.git'), { recursive: true });
  fs.mkdirSync(path.join(repoFolder, 'src', 'billing'), { recursive: true });
  fs.writeFileSync(path.join(repoFolder, '.git', 'config'), gitConfigWith(originUrl));
  return repoFolder;
}

const originUrls = [
  ['ssh url', 'git@github.com:Acme/Shop.git'],
  ['https url', 'https://github.com/acme/shop'],
  ['https url ending in .git', 'https://github.com/acme/shop.git'],
  ['ssh scheme url', 'ssh://git@github.com/acme/shop.git'],
] as const;

for (const [shape, originUrl] of originUrls) {
  test(`reads the github repo of the origin: ${shape}`, () => {
    const repoFolder = repoWith(shape.replace(/\W/g, '-'), originUrl);
    assert.strictEqual(originRepoOf(path.join(repoFolder, 'src', 'billing', 'ledger.ts')), 'acme/shop');
  });
}

test('reads the shared config of a worktree through its commondir', () => {
  const mainFolder = repoWith('main', 'git@github.com:acme/shop.git');
  const worktreeGitDir = path.join(mainFolder, '.git', 'worktrees', 'feature');
  const worktreeFolder = path.join(scratchDirectory, 'feature');
  fs.mkdirSync(worktreeGitDir, { recursive: true });
  fs.mkdirSync(worktreeFolder, { recursive: true });
  fs.writeFileSync(path.join(worktreeGitDir, 'commondir'), '../..\n');
  fs.writeFileSync(path.join(worktreeFolder, '.git'), `gitdir: ${worktreeGitDir}\n`);

  assert.strictEqual(originRepoOf(path.join(worktreeFolder, 'ledger.ts')), 'acme/shop');
});

test('reads a .git file whose gitdir is relative', () => {
  const realGitDir = path.join(scratchDirectory, 'relative-git');
  const checkoutFolder = path.join(scratchDirectory, 'relative-checkout');
  fs.mkdirSync(realGitDir, { recursive: true });
  fs.mkdirSync(checkoutFolder, { recursive: true });
  fs.writeFileSync(path.join(realGitDir, 'config'), gitConfigWith('git@github.com:acme/shop.git'));
  fs.writeFileSync(path.join(checkoutFolder, '.git'), 'gitdir: ../relative-git\n');

  assert.strictEqual(originRepoOf(path.join(checkoutFolder, 'ledger.ts')), 'acme/shop');
});

test('knows no repo when the origin is not on github', () => {
  const repoFolder = repoWith('gitlab', 'git@gitlab.com:acme/shop.git');
  assert.strictEqual(originRepoOf(path.join(repoFolder, 'ledger.ts')), null);
});

test('knows no repo when there is no origin remote', () => {
  const repoFolder = repoWith('no-origin', 'unused');
  fs.writeFileSync(path.join(repoFolder, '.git', 'config'), '[remote "upstream"]\n\turl = git@github.com:acme/shop.git\n');
  assert.strictEqual(originRepoOf(path.join(repoFolder, 'ledger.ts')), null);
});

test('knows no repo when the .git file points nowhere', () => {
  const checkoutFolder = path.join(scratchDirectory, 'broken-checkout');
  fs.mkdirSync(checkoutFolder, { recursive: true });
  fs.writeFileSync(path.join(checkoutFolder, '.git'), 'gitdir: ../missing\n');
  assert.strictEqual(originRepoOf(path.join(checkoutFolder, 'ledger.ts')), null);
});
