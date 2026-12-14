import { prefersReducedMotion } from 'svelte/motion'

import type { BoardMessage, BoardSession } from '../../../shared/board-session.ts'
import { timelineEndMs } from '../facts/timeline.ts'

const EVENTS_PATH = '/events'
const RECONNECT_AFTER_MS = 3_000
// The server pings on every reread, 5 seconds apart, so 15 seconds of nothing means the stream is dead.
const SILENT_AFTER_MS = 15_000
const CLOCK_TICK_MS = 1_000
const SPINNER_FRAME_MS = 120
// Long enough for the row to move, light up and fade, as set in board.css.
const CHANGE_SHOWN_MS = 2_600

export type Connection = 'connecting' | 'live' | 'lost'

/** What changed in a session with the last message, so the page can show it moving. */
export type SessionChange = { doneBefore: number; finishedStepIndexes: number[] }

export const board = $state({
  sessions: [] as BoardSession[],
  connection: 'connecting' as Connection,
  hasSessionList: false,
  messageCount: 0,
  nowMs: Date.now(),
  spinnerFrame: 0,
  changes: {} as Record<string, SessionChange>,
})

const changeClearTimers = new Map<string, ReturnType<typeof setTimeout>>()

let source: EventSource | undefined
let lastHeardAtMs = Date.now()

export const isFrozen = () => board.connection !== 'live'

export const currentTimelineEndMs = () => timelineEndMs(board.nowMs, isFrozen())

const progressSignature = (session: BoardSession) => JSON.stringify([session.group, session.task, session.steps.map(({ state }) => state)])

function changeBetween(previous: BoardSession, next: BoardSession): SessionChange {
  const finishedStepIndexes = next.steps.flatMap(({ state }, index) => (state === 'done' && previous.steps[index]?.state !== 'done' ? [index] : []))
  const doneBefore = previous.steps.filter(({ state }) => state === 'done').length

  return { doneBefore, finishedStepIndexes }
}

function markChanges(nextSessions: BoardSession[]) {
  const previousById = new Map(board.sessions.map(session => [session.sessionId, session]))

  for (const session of nextSessions) {
    const previous = previousById.get(session.sessionId)
    const hasChanged = previous === undefined || progressSignature(previous) !== progressSignature(session)
    if (!hasChanged) continue

    const { sessionId } = session
    board.changes[sessionId] = previous ? changeBetween(previous, session) : { doneBefore: 0, finishedStepIndexes: [] }
    clearTimeout(changeClearTimers.get(sessionId))
    changeClearTimers.set(sessionId, setTimeout(() => delete board.changes[sessionId], CHANGE_SHOWN_MS))
  }
}

function hearServer() {
  lastHeardAtMs = Date.now()
  board.connection = 'live'
  board.nowMs = lastHeardAtMs
}

function receiveMessage({ sessions }: BoardMessage) {
  if (board.hasSessionList) markChanges(sessions)

  board.sessions = sessions
  board.hasSessionList = true
  board.messageCount += 1
  hearServer()
}

function receivePing() {
  if (board.hasSessionList) hearServer()
}

function loseServer() {
  if (board.connection === 'lost') return

  board.connection = 'lost'
  board.nowMs = Date.now()
}

export function connectBoardFeed() {
  source?.close()
  const thisSource = new EventSource(EVENTS_PATH)
  source = thisSource

  thisSource.onmessage = event => receiveMessage(JSON.parse(event.data) as BoardMessage)
  thisSource.addEventListener('ping', receivePing)
  thisSource.onerror = () => {
    loseServer()
    // EventSource retries a dropped stream by itself, but gives up when the first answer is an error, as from the Vite proxy.
    if (thisSource.readyState === EventSource.CLOSED) setTimeout(connectBoardFeed, RECONNECT_AFTER_MS)
  }
}

function reconnectWhenSilent() {
  if (board.connection !== 'live' || Date.now() - lastHeardAtMs <= SILENT_AFTER_MS) return

  loseServer()
  connectBoardFeed()
}

/** Timers and the "now" line move every second while live, and stand still at the moment the server was lost. */
export function startBoardClock() {
  setInterval(() => {
    if (!isFrozen()) board.nowMs = Date.now()
    reconnectWhenSilent()
  }, CLOCK_TICK_MS)

  setInterval(() => {
    if (!isFrozen() && !prefersReducedMotion.current) board.spinnerFrame += 1
  }, SPINNER_FRAME_MS)
}
