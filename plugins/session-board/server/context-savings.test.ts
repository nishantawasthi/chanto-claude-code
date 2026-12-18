import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'

import type { BoardSession } from '../shared/board-session.ts'
import { withContextSavings } from './context-savings.ts'

let folder = ''

function boardSession(sessionId: string): BoardSession {
  return { sessionId, sessionName: sessionId, isBusy: false, steps: [], agents: [], heartbeatAtMs: 0, group: 'idle' }
}

before(async () => {
  folder = await mkdtemp(join(tmpdir(), 'context-savings-'))
  await writeFile(join(folder, 'saving.json'), JSON.stringify({ sessionId: 'saving', caps: 3, charactersKeptOut: 61_000, readBacks: 1, wholeUses: 0, updatedAt: '' }))
  await writeFile(join(folder, 'broken.json'), '{"caps": 3')
  await writeFile(join(folder, 'wrong-shape.json'), JSON.stringify({ caps: 'three' }))
})

after(() => rm(folder, { recursive: true, force: true }))

test('a session with a context-guard totals file gets its caps, characters kept out and read-backs', async () => {
  const [session] = await withContextSavings([boardSession('saving')], folder)

  assert.deepEqual(session.contextSavings, { caps: 3, charactersKeptOut: 61_000, readBacks: 1 })
})

test('a session with no file, a broken file or a file of the wrong shape gets no savings', async () => {
  const sessions = await withContextSavings(['none', 'broken', 'wrong-shape'].map(boardSession), folder)

  assert.deepEqual(sessions.map(session => session.contextSavings), [undefined, undefined, undefined])
})

test('a missing folder leaves every session without savings', async () => {
  const sessions = await withContextSavings([boardSession('saving')], join(folder, 'missing'))

  assert.equal(sessions[0].contextSavings, undefined)
})
