import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

import type { BoardSession, ContextSavings } from '../shared/board-session.ts'

const SAFE_SESSION_ID = /^[\w-]+$/

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null

function isContextSavings(parsed: unknown): parsed is ContextSavings {
  if (!isRecord(parsed)) return false

  const { caps, charactersKeptOut, readBacks } = parsed
  return typeof caps === 'number' && typeof charactersKeptOut === 'number' && typeof readBacks === 'number'
}

// context-guard is optional and writes each file by rename, so a missing or unreadable file only means no savings line.
// The id comes from a progress file, so one that could climb out of the folder is refused.
async function readContextSavings(folder: string, sessionId: string): Promise<ContextSavings | undefined> {
  if (!SAFE_SESSION_ID.test(sessionId)) return undefined

  try {
    const parsed: unknown = JSON.parse(await readFile(join(folder, `${sessionId}.json`), 'utf8'))
    if (!isContextSavings(parsed)) return undefined

    return { caps: parsed.caps, charactersKeptOut: parsed.charactersKeptOut, readBacks: parsed.readBacks }
  } catch {
    return undefined
  }
}

export async function withContextSavings(sessions: BoardSession[], folder: string): Promise<BoardSession[]> {
  const savingsPerSession = await Promise.all(sessions.map(session => readContextSavings(folder, session.sessionId)))

  return sessions.map((session, index) => {
    const contextSavings = savingsPerSession[index]
    return contextSavings ? { ...session, contextSavings } : session
  })
}
