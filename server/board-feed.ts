import type { BoardSession } from '../shared/board-session.ts'

export type BoardClient = { write(chunk: string): unknown }

type BoardFeedSources = {
  readSessions: () => Promise<BoardSession[]>
  nowMs: () => number
}

export function createBoardFeed({ readSessions, nowMs }: BoardFeedSources) {
  const clients = new Set<BoardClient>()
  let sessionsJson: string | undefined
  let refreshing = Promise.resolve()

  function send(client: BoardClient, json: string) {
    client.write(`data: {"sessions":${json},"sentAtMs":${nowMs()}}\n\n`)
  }

  async function sendIfChanged() {
    const freshJson = JSON.stringify(await readSessions())
    if (freshJson === sessionsJson) return

    sessionsJson = freshJson
    for (const client of clients) send(client, freshJson)
  }

  // One read at a time, in order, so an older read never overwrites a newer one.
  function refresh(): Promise<void> {
    refreshing = refreshing.then(sendIfChanged).catch(error => console.error('Reading the session files failed:', error))
    return refreshing
  }

  function addClient(client: BoardClient): () => void {
    clients.add(client)
    if (sessionsJson !== undefined) send(client, sessionsJson)

    return () => clients.delete(client)
  }

  return { refresh, addClient }
}
