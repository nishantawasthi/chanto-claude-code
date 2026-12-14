import type { BoardSession } from '../../../shared/board-session.ts'
import { nameOf } from '../facts/session-facts.ts'

const GONE_NOTICE_SHOWN_MS = 5_000

/** The session whose detail pane is open, read by the rows to mark it, and the short note left when it leaves the feed. */
export const detail = $state({ sessionId: null as string | null, goneNotice: '' })

let opener: HTMLElement | null = null
let goneNoticeTimer: ReturnType<typeof setTimeout> | undefined

function rowOf(sessionId: string): HTMLElement | null {
  if (opener?.isConnected) return opener
  return document.querySelector<HTMLElement>(`[data-session="${CSS.escape(sessionId)}"]`)
}

export function openDetail(sessionId: string) {
  const focused = document.activeElement
  opener = focused instanceof HTMLElement && focused.dataset.session === sessionId ? focused : null

  detail.sessionId = sessionId
  detail.goneNotice = ''
}

/** Focus goes back to the row that opened the pane, or to another row of that session when the first one moved section. */
export function closeDetail() {
  const { sessionId } = detail
  if (sessionId === null) return

  detail.sessionId = null
  rowOf(sessionId)?.focus()
}

/** The pane the user was in is gone, so focus goes to the first filter instead of falling to the page. */
export function closeGoneDetail(session: BoardSession) {
  detail.sessionId = null
  document.querySelector<HTMLElement>('.filter')?.focus()
  detail.goneNotice = `${nameOf(session)} left the board, so its details closed.`

  clearTimeout(goneNoticeTimer)
  goneNoticeTimer = setTimeout(() => (detail.goneNotice = ''), GONE_NOTICE_SHOWN_MS)
}
