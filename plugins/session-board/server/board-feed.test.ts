import assert from 'node:assert/strict'
import { test } from 'node:test'

import type { BoardMessage, BoardSession } from '../shared/board-session.ts'
import { createBoardFeed } from './board-feed.ts'

const SENT_AT_MS = 1_800_000_000_000

const idleSession: BoardSession = {
  sessionId: 'session-a',
  sessionName: 'Session A',
  isBusy: false,
  steps: [],
  agents: [],
  heartbeatAtMs: SENT_AT_MS,
  group: 'idle',
}

function recordingClient() {
  const messages: BoardMessage[] = []
  const client = { messages, pingCount: 0, hasEnded: false, write: (_chunk: string) => {}, end: () => {} }

  client.write = (chunk: string) => {
    if (chunk.startsWith('event: ping')) client.pingCount += 1
    else messages.push(JSON.parse(chunk.replace(/^data: /, '')))
  }
  client.end = () => {
    client.hasEnded = true
  }

  return client
}

function feedOver(sessionsByRead: BoardSession[][]) {
  let readCount = 0
  const readSessions = async () => sessionsByRead[Math.min(readCount++, sessionsByRead.length - 1)]

  return createBoardFeed({ readSessions, nowMs: () => SENT_AT_MS })
}

test('a client gets the current list on connect', async () => {
  const feed = feedOver([[idleSession]])
  await feed.refresh()

  const client = recordingClient()
  feed.addClient(client)

  assert.deepEqual(client.messages, [{ sessions: [idleSession], sentAtMs: SENT_AT_MS }])
})

test('no message when nothing changed', async () => {
  const feed = feedOver([[idleSession], [idleSession], [idleSession]])
  const client = recordingClient()
  feed.addClient(client)

  await feed.refresh()
  await feed.refresh()
  await feed.refresh()

  assert.equal(client.messages.length, 1)
})

test('a message when the list changed', async () => {
  const workingSession: BoardSession = { ...idleSession, isBusy: true, group: 'working' }
  const feed = feedOver([[idleSession], [workingSession]])
  const client = recordingClient()
  feed.addClient(client)

  await feed.refresh()
  await feed.refresh()

  assert.deepEqual(client.messages.map(message => message.sessions), [[idleSession], [workingSession]])
})

test('a client that left gets no more messages', async () => {
  const feed = feedOver([[], [idleSession]])
  const client = recordingClient()
  const removeClient = feed.addClient(client)

  await feed.refresh()
  removeClient()
  await feed.refresh()

  assert.equal(client.messages.length, 1)
})

test('a ping goes out on every read, changed or not', async () => {
  const feed = feedOver([[idleSession], [idleSession]])
  const client = recordingClient()
  feed.addClient(client)

  await feed.refresh()
  await feed.refresh()

  assert.equal(client.messages.length, 1)
  assert.equal(client.pingCount, 2)
})

test('a failed read is logged, ends every client stream, and the next read serves a client that came back', async t => {
  t.mock.method(console, 'error', () => {})
  let hasFailed = false
  const readSessions = async () => {
    if (hasFailed) return [idleSession]
    hasFailed = true
    throw new Error('disk gone')
  }
  const feed = createBoardFeed({ readSessions, nowMs: () => SENT_AT_MS })
  const lostClient = recordingClient()
  feed.addClient(lostClient)

  await feed.refresh()
  const returnedClient = recordingClient()
  feed.addClient(returnedClient)
  await feed.refresh()

  assert.equal(lostClient.hasEnded, true)
  assert.deepEqual(lostClient.messages, [])
  assert.deepEqual(returnedClient.messages.map(message => message.sessions), [[idleSession]])
})
