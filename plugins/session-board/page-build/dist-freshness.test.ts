import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

import { hashPageSources, PAGE_SOURCES_PATH } from './page-sources.mjs'

test('dist/ is built from the current page source', () => {
  const builtFromHashes: Record<string, string> = JSON.parse(readFileSync(PAGE_SOURCES_PATH, 'utf8'))
  const currentHashes = hashPageSources()

  const pagePaths = new Set([...Object.keys(builtFromHashes), ...Object.keys(currentHashes)])
  const changedPaths = [...pagePaths].filter(path => builtFromHashes[path] !== currentHashes[path])

  assert.deepEqual(changedPaths, [], 'These page files changed after the last build: run pnpm run build and commit dist/')
})
