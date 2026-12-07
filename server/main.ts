import { watch } from 'node:fs'
import { readFile, stat } from 'node:fs/promises'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { homedir } from 'node:os'
import { extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { isAllowedHost } from './allowed-host.ts'
import { createBoardFeed } from './board-feed.ts'
import { readBoardSessions } from './board-sessions.ts'

const HOST = '127.0.0.1'
const PORT = 4790
// Stale and hidden marks change with time alone, so the folder is read again even when nothing in it changed.
const REREAD_EVERY_MS = 5_000
const WATCH_SETTLE_MS = 100

const CONTENT_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
}

const progressFolder = process.env.SESSION_PROGRESS_FOLDER ?? join(homedir(), '.claude', 'session-progress')
const distFolder = fileURLToPath(new URL('../dist/', import.meta.url))
const boardFeed = createBoardFeed({ readSessions: () => readBoardSessions(progressFolder, Date.now()), nowMs: Date.now })

let settleTimer: NodeJS.Timeout | undefined

function refreshSoon() {
  clearTimeout(settleTimer)
  settleTimer = setTimeout(boardFeed.refresh, WATCH_SETTLE_MS)
}

// shortcut: a folder missing at start is never watched, so its changes show only on the 5 second reread; restart once the mod has made it.
function watchProgressFolder() {
  try {
    watch(progressFolder, refreshSoon).on('error', error => console.error(`Watching ${progressFolder} failed:`, error))
  } catch (error) {
    console.error(`Cannot watch ${progressFolder}, so changes show on the ${REREAD_EVERY_MS} ms reread:`, error)
  }
}

function streamBoardEvents(request: IncomingMessage, response: ServerResponse) {
  response.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' })
  const removeClient = boardFeed.addClient(response)
  request.on('close', removeClient)
}

async function isFile(filePath: string): Promise<boolean> {
  return stat(filePath).then(fileStats => fileStats.isFile(), () => false)
}

async function serveDistFile(pathname: string, response: ServerResponse) {
  const requestedPath = join(distFolder, pathname)
  const filePath = requestedPath.startsWith(distFolder) && (await isFile(requestedPath)) ? requestedPath : join(distFolder, 'index.html')

  try {
    const body = await readFile(filePath)
    response.writeHead(200, { 'Content-Type': CONTENT_TYPES[extname(filePath)] ?? 'application/octet-stream' })
    response.end(body)
  } catch {
    response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
    response.end('The page is not built yet. Run npm run build.')
  }
}

const server = createServer((request, response) => {
  if (!isAllowedHost(request.headers.host, PORT)) {
    response.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' })
    response.end('Forbidden host.')
    return
  }

  const { pathname } = new URL(request.url ?? '/', `http://${HOST}`)

  if (pathname === '/events') streamBoardEvents(request, response)
  else void serveDistFile(pathname, response)
})

server.listen(PORT, HOST, () => console.log(`Session board on http://${HOST}:${PORT}, reading ${progressFolder}`))
watchProgressFolder()
setInterval(boardFeed.refresh, REREAD_EVERY_MS)
void boardFeed.refresh()
