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
  let attemptCount = 0

  const watchFolder = (_folder: string, onChange: () => void) => {
    attemptCount += 1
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
    attemptCount: () => attemptCount,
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

test('a watcher that keeps breaking is logged once until a watch lasts a reread', async t => {
  const loggedErrors = silenceErrors(t)
  const folder = missingProgressFolder()
  const board = watchedProgressFolder(folder)
  mkdirSync(folder)
  await board.keepWatching()

  board.openWatchers()[0].emit('error', new Error('watch broke'))
  await board.keepWatching()
  board.openWatchers()[0].emit('error', new Error('watch broke again'))
  assert.equal(loggedErrors.mock.callCount(), 1)

  await board.keepWatching()
  await board.keepWatching()
  board.openWatchers()[0].emit('error', new Error('watch broke later'))
  assert.equal(loggedErrors.mock.callCount(), 2)
})

test('a folder that cannot be looked up is logged once, unlike one that is only missing', async t => {
  const loggedErrors = silenceErrors(t)
  const missing = watchedProgressFolder(missingProgressFolder())
  const unreadable = watchedProgressFolder(`${missingProgressFolder()}\0`)

  await missing.keepWatching()
  assert.equal(loggedErrors.mock.callCount(), 0)

  await unreadable.keepWatching()
  await unreadable.keepWatching()
  assert.equal(loggedErrors.mock.callCount(), 1)
})

test('a folder that cannot be watched is tried on every reread and logged once', async t => {
  const loggedErrors = silenceErrors(t)
  const folder = missingProgressFolder()
  const board = watchedProgressFolder(folder, { isWatchRefused: true })
  mkdirSync(folder)

  await board.keepWatching()
  await board.keepWatching()

  assert.equal(board.openWatchers().length, 0)
  assert.equal(board.attemptCount(), 2)
  assert.equal(loggedErrors.mock.callCount(), 1)
})
