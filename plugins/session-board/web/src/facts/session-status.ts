import type { BoardSession } from '../../../shared/board-session.ts'
import { GROUP_TITLES, needsYou } from './session-facts.ts'

export type SessionStatus = { title: string; icon: string; tone: string }

const YOUR_TURN: SessionStatus = { title: GROUP_TITLES.idle, icon: 'i-idle', tone: 'idle' }
const STOPPED: SessionStatus = { title: 'Stopped', icon: 's-stopped', tone: 'stopped' }
const NEEDS_YOU: SessionStatus = { title: 'Needs you', icon: 'i-alarm', tone: 'blocked' }

/** An idle session with no last turn, new or from an older session-progress, reads as your turn, as it does in the terminal. */
export function statusOf(session: BoardSession): SessionStatus {
  const { group, lastTurn } = session
  if (group !== 'idle') return { title: GROUP_TITLES[group], icon: `i-${group}`, tone: group }
  if (needsYou(session)) return NEEDS_YOU

  return lastTurn?.isAnswered === false ? STOPPED : YOUR_TURN
}
