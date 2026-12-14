import assert from 'node:assert/strict'
import { join } from 'node:path'
import { test } from 'node:test'

import { progressFolderFrom } from './progress-folder.ts'

const CONFIG_DIR = join('config', 'claude')
const HOME_DIR = join('home', 'someone')
const PROFILE_DIR = join('Users', 'someone')

test('CLAUDE_CONFIG_DIR wins over HOME and USERPROFILE', () => {
  const env = { CLAUDE_CONFIG_DIR: CONFIG_DIR, HOME: HOME_DIR, USERPROFILE: PROFILE_DIR }

  assert.equal(progressFolderFrom(env), join(CONFIG_DIR, 'session-progress'))
})

test('without CLAUDE_CONFIG_DIR the folder is in .claude under HOME', () => {
  const env = { HOME: HOME_DIR, USERPROFILE: PROFILE_DIR }

  assert.equal(progressFolderFrom(env), join(HOME_DIR, '.claude', 'session-progress'))
})

test('without HOME the folder is in .claude under USERPROFILE, as on Windows', () => {
  const env = { USERPROFILE: PROFILE_DIR }

  assert.equal(progressFolderFrom(env), join(PROFILE_DIR, '.claude', 'session-progress'))
})

test('with none of the three set it names all three in the error', () => {
  assert.throws(() => progressFolderFrom({}), /CLAUDE_CONFIG_DIR, HOME or USERPROFILE/)
})

test('an empty value counts as unset', () => {
  const env = { CLAUDE_CONFIG_DIR: '', HOME: '', USERPROFILE: PROFILE_DIR }

  assert.equal(progressFolderFrom(env), join(PROFILE_DIR, '.claude', 'session-progress'))
})
