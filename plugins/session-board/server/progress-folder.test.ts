import assert from 'node:assert/strict'
import { join } from 'node:path'
import { test } from 'node:test'

import { contextSavingsFolderFrom, progressFolderFrom } from './progress-folder.ts'

const CONFIG_DIR = join('config', 'claude')
const HOME_DIR = join('home', 'someone')
const PROFILE_DIR = join('Users', 'someone')

test('CLAUDE_CONFIG_DIR wins over USERPROFILE and HOME', () => {
  const env = { CLAUDE_CONFIG_DIR: CONFIG_DIR, HOME: HOME_DIR, USERPROFILE: PROFILE_DIR }

  assert.equal(progressFolderFrom(env), join(CONFIG_DIR, 'session-progress'))
})

test('without CLAUDE_CONFIG_DIR the folder is in .claude under USERPROFILE, which beats the HOME that Git Bash sets on Windows', () => {
  const env = { HOME: HOME_DIR, USERPROFILE: PROFILE_DIR }

  assert.equal(progressFolderFrom(env), join(PROFILE_DIR, '.claude', 'session-progress'))
})

test('without USERPROFILE the folder is in .claude under HOME, as on macOS and Linux', () => {
  const env = { HOME: HOME_DIR }

  assert.equal(progressFolderFrom(env), join(HOME_DIR, '.claude', 'session-progress'))
})

test('with none of the three set it names all three in the error', () => {
  assert.throws(() => progressFolderFrom({}), /Set CLAUDE_CONFIG_DIR, USERPROFILE or HOME to find the Claude config folder\./)
})

test('an empty value counts as unset', () => {
  const env = { CLAUDE_CONFIG_DIR: '', HOME: HOME_DIR, USERPROFILE: '' }

  assert.equal(progressFolderFrom(env), join(HOME_DIR, '.claude', 'session-progress'))
})

test('the context-guard savings folder sits beside the progress folder', () => {
  const env = { HOME: HOME_DIR }

  assert.equal(contextSavingsFolderFrom(env), join(HOME_DIR, '.claude', 'context-guard'))
})
