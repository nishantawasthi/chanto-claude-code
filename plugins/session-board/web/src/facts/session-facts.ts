import { type BoardSession, type ContextSavings, type ProgressStep, type SessionGroup, STALE_AFTER_MS, type StepState, type WaitKind } from '../../../shared/board-session.ts'

const SECOND_MS = 1000

export type AlertKind = WaitKind | 'request' | 'quiet'

export type Filter = 'all' | SessionGroup

export const STATE_WORDS: Record<StepState, string> = {
  done: 'Done',
  active: 'In progress',
  review: 'In review',
  fixing: 'Fixing',
  waiting: 'Waiting',
  blocked: 'Blocked',
}

export const GROUP_TITLES: Record<SessionGroup, string> = { idle: 'Idle', working: 'Working', done: 'Done', stale: 'Gone quiet' }

const AGENT_ICONS: Record<string, string> = {
  'ui-designer': 'a-ui-designer',
  'ui-reviewer': 's-review',
  coder: 'a-coder',
  'code-reviewer': 'a-code-reviewer',
  researcher: 'a-researcher',
  'claude-code-guide': 'a-claude-code-guide',
}

export const agentIconOf = (agentType: string) => AGENT_ICONS[agentType] ?? 'a-general'

export const ALERT_ICONS: Record<AlertKind, string> = { permission: 's-blocked', question: 's-blocked', request: 's-blocked', quiet: 'i-stale' }

export const nameOf = (session: BoardSession) => session.sessionName || session.sessionId.slice(0, 8)

export const countDone = (session: BoardSession) => session.steps.filter(({ state }) => state === 'done').length

export const blockedStepOf = (session: BoardSession) => session.steps.find(({ state }) => state === 'blocked')

/** What the session reported it needs from you, or else its blocked step. */
export function openRequestOf(session: BoardSession): { ask: string; sinceMs?: number } | undefined {
  const blockedStep = blockedStepOf(session)

  return session.needsYou ?? (blockedStep && { ask: blockedStep.title, sinceMs: session.blockedSinceMs })
}

export function needsYou(session: BoardSession): boolean {
  return session.waitingOn !== undefined || session.group === 'stale' || openRequestOf(session) !== undefined
}

/** An idle session that asks nothing of you. */
export const isResting = (session: BoardSession) => session.group === 'idle' && !needsYou(session)

export function isListedUnder(filter: Filter, session: BoardSession): boolean {
  if (filter === 'all') return true

  return filter === 'idle' ? isResting(session) : session.group === filter
}

export function alertKindOf(session: BoardSession): AlertKind {
  if (session.waitingOn) return session.waitingOn.kind

  return session.group === 'stale' ? 'quiet' : 'request'
}

export const waitSinceMsOf = (session: BoardSession) => (alertKindOf(session) === 'request' ? openRequestOf(session)?.sinceMs : session.waitingOn?.sinceMs)

const waitsOnAnswer = (session: BoardSession) => needsYou(session) && alertKindOf(session) !== 'quiet'

function compareAnswerWaits(a: BoardSession, b: BoardSession): number {
  const waitingOrder = Number(waitsOnAnswer(b)) - Number(waitsOnAnswer(a))
  if (waitingOrder !== 0 || !waitsOnAnswer(a)) return waitingOrder

  return (waitSinceMsOf(a) ?? 0) - (waitSinceMsOf(b) ?? 0)
}

/** Sessions that wait on an answer come first, the longest wait on top; everything else keeps its order. */
export const waitsOnAnswerFirst = (sessions: BoardSession[]) => sessions.toSorted(compareAnswerWaits)

const restingSinceMsOf = (session: BoardSession) => session.lastTurn?.endedAtMs ?? Number.MAX_SAFE_INTEGER

export const longestRestFirst = (sessions: BoardSession[]) => sessions.toSorted((a, b) => restingSinceMsOf(a) - restingSinceMsOf(b))

/** The step started and not done, or else the first one still waiting. */
export function currentStepOf(session: BoardSession): ProgressStep | undefined {
  const startedStep = session.steps.find(({ state }) => state !== 'done' && state !== 'waiting')
  return startedStep ?? session.steps.find(({ state }) => state === 'waiting')
}

/** Counts to the last heartbeat once a session goes quiet, and is undefined when the session never reported its start. */
export function openMsOf(session: BoardSession, nowMs: number): number | undefined {
  if (session.startedAtMs === undefined) return undefined

  const isQuiet = nowMs - session.heartbeatAtMs > STALE_AFTER_MS

  return (isQuiet ? session.heartbeatAtMs : nowMs) - session.startedAtMs
}

export function formatElapsed(elapsedMs: number): string {
  const totalSeconds = Math.max(0, Math.floor(elapsedMs / SECOND_MS))
  const totalMinutes = Math.floor(totalSeconds / 60)
  const hours = Math.floor(totalMinutes / 60)

  if (hours > 0) return `${hours}h ${totalMinutes % 60}m`
  if (totalMinutes > 0) return `${totalMinutes}m ${String(totalSeconds % 60).padStart(2, '0')}s`
  return `${totalSeconds}s`
}

export function formatElapsedShort(elapsedMs: number): string {
  const totalSeconds = Math.max(0, Math.floor(elapsedMs / SECOND_MS))
  const totalMinutes = Math.floor(totalSeconds / 60)

  if (totalMinutes >= 60) return `${Math.floor(totalMinutes / 60)}h ${totalMinutes % 60}m`
  if (totalMinutes > 0) return `${totalMinutes}m`
  return `${totalSeconds}s`
}

export const formatClock = (atMs: number) => new Date(atMs).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })

const THOUSAND = 1000
const MILLION = 1_000_000

function compactCount(count: number): string {
  if (count >= MILLION) return `${Number((count / MILLION).toFixed(1))}M`
  if (count >= 10 * THOUSAND) return `${Math.round(count / THOUSAND)}k`
  if (count >= THOUSAND) return `${Number((count / THOUSAND).toFixed(1))}k`
  return String(count)
}

const countOf = (count: number, noun: string) => `${count} ${noun}${count === 1 ? '' : 's'}`

export const contextSavingsLine = ({ caps, charactersKeptOut, readBacks }: ContextSavings) =>
  `Context guard kept ${compactCount(charactersKeptOut)} characters out in ${countOf(caps, 'cap')}, ${countOf(readBacks, 'read back')}`
