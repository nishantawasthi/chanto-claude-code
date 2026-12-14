import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { mkdirSync, mkdtempSync, renameSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'

import { createProgressWatch } from './progress-watch.ts'

type FakeWatcher = EventEmitter & { isClosed: boolean; close(): void; fireChange(): void }

function missingProgressFolder(): string {
  return join(mkdtempSync(join(tmpdir(), 'session-board-watch-')), 'session-progress')
}

// Platform watch timing differs on macOS, Linux and Windows, so the tests watch through a fake and check only which watchers are open.
function watchedProgressFolder(folder: string, { isWatchRefused = false } = {}) {
  const watchers: FakeWatcher[] = []
  let changeCount = 0

  const watchFolder = (_folder: string, onChange: () => void) => {
    if (isWatchRefused) throw new Error('watch refused')

    const watcher = Object.assign(new EventEmitter(), { isClosed: false, close() {}, fireChange: onChange })
    watcher.close = () => {
      watcher.isClosed = true
    }
    watchers.push(watcher)
    return watcher
  }
  const progressWatch = createProgressWatch({ folder, onChange: () => (changeCount += 1), watchFolder })

  return {
    keepWatching: progressWatch.keepWatching,
    openWatchers: () => watchers.filter(watcher => !watcher.isClosed),
    startedCount: () => watchers.length,
    changeCount: () => changeCount,
  }
}

function silenceErrors(t: TestContext) {
  return t.mock.method(console, 'error', () => {})
}

test('a progress folder made after the board started is watched once it appears, by one watcher', async () => {
  const folder = missingProgressFolder()
  const board = watchedProgressFolder(folder)

  await board.keepWatching()
  assert.equal(board.startedCount(), 0)

  mkdirSync(folder)
  await board.keepWatching()
  await board.keepWatching()
  board.openWatchers()[0].fireChange()

  assert.equal(board.openWatchers().length, 1)
  assert.equal(board.startedCount(), 1)
  assert.equal(board.changeCount(), 1)
})

test('a progress folder removed and made again is watched afresh', async () => {
  const folder = missingProgressFolder()
  const board = watchedProgressFolder(folder)
  mkdirSync(folder)
  await board.keepWatching()

  rmSync(folder, { recursive: true })
  await board.keepWatching()
  assert.equal(board.openWatchers().length, 0)

  // The new folder is made before the old one goes, so it cannot get the old inode back.
  mkdirSync(folder)
  await board.keepWatching()
  const replacement = `${folder}-new`
  mkdirSync(replacement)
  rmSync(folder, { recursive: true })
  renameSync(replacement, folder)
  await board.keepWatching()

  assert.equal(board.openWatchers().length, 1)
  assert.equal(board.startedCount(), 3)
})

test('a watcher error is logged and the next reread watches again', async t => {
  const loggedErrors = silenceErrors(t)
  const folder = missingProgressFolder()
  const board = watchedProgressFolder(folder)
  mkdirSync(folder)
  await board.keepWatching()

  board.openWatchers()[0].emit('error', new Error('watch broke'))
  assert.equal(board.openWatchers().length, 0)
  assert.equal(loggedErrors.mock.callCount(), 1)

  await board.keepWatching()
  assert.equal(board.openWatchers().length, 1)
  assert.equal(board.startedCount(), 2)
})

test('a folder that cannot be watched is logged once and left to the reread', async t => {
  const loggedErrors = silenceErrors(t)
  const folder = missingProgressFolder()
  const board = watchedProgressFolder(folder, { isWatchRefused: true })
  mkdirSync(folder)

  await board.keepWatching()
  await board.keepWatching()

  assert.equal(board.openWatchers().length, 0)
  assert.equal(loggedErrors.mock.callCount(), 1)
})
