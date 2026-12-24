import { readFile } from 'node:fs/promises'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { BOARD_HOST, BOARD_IDENTITY_PATH, boardPortFrom } from '../shared/board-port.ts'
import { hasErrorCode } from '../shared/error-details.ts'
import { readPluginVersion } from '../shared/plugin-version.ts'
import { isAllowedHost } from './allowed-host.ts'
import { createBoardFeed } from './board-feed.ts'
import { readBoardSessions } from './board-sessions.ts'
import { withContextSavings } from './context-savings.ts'
import { contextSavingsFolderFrom, progressFolderFrom } from './progress-folder.ts'
import { createProgressWatch } from './progress-watch.ts'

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

const requestedPort = boardPortFrom(process.env)
const pluginVersion = readPluginVersion()
const progressFolder = progressFolderFrom(process.env)
const contextSavingsFolder = contextSavingsFolderFrom(process.env)
const distFolder = fileURLToPath(new URL('../dist/', import.meta.url))
const boardFeed = createBoardFeed({ readSessions: async () => withContextSavings(await readBoardSessions(progressFolder, Date.now()), contextSavingsFolder), nowMs: Date.now })

let settleTimer: NodeJS.Timeout | undefined

function refreshSoon() {
  clearTimeout(settleTimer)
  settleTimer = setTimeout(boardFeed.refresh, WATCH_SETTLE_MS)
}

const progressWatch = createProgressWatch({ folder: progressFolder, onChange: refreshSoon })
const contextSavingsWatch = createProgressWatch({ folder: contextSavingsFolder, onChange: refreshSoon })

function reread() {
  void progressWatch.keepWatching()
  void contextSavingsWatch.keepWatching()
  void boardFeed.refresh()
}

function streamBoardEvents(request: IncomingMessage, response: ServerResponse) {
  response.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' })
  const removeClient = boardFeed.addClient(response)
  request.on('close', removeClient)
}

// The launcher asks this to tell its own board, and which version runs, from another program on the port.
function sendBoardIdentity(response: ServerResponse) {
  response.writeHead(200, { 'Content-Type': 'application/json' })
  response.end(JSON.stringify({ version: pluginVersion, processId: process.pid }))
}

function sendText(response: ServerResponse, status: number, text: string) {
  response.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' })
  response.end(text)
}

const isNoSuchFile = (error: unknown) => ['ENOENT', 'ENOTDIR', 'EISDIR'].some(code => hasErrorCode(error, code))

async function serveDistFile(pathname: string, response: ServerResponse) {
  const isPage = pathname === '/'
  const filePath = join(distFolder, isPage ? 'index.html' : pathname)
  if (!filePath.startsWith(distFolder)) return sendText(response, 404, 'Not found.')

  try {
    const body = await readFile(filePath)
    response.writeHead(200, { 'Content-Type': CONTENT_TYPES[extname(filePath)] ?? 'application/octet-stream' })
    response.end(body)
  } catch (error) {
    if (isNoSuchFile(error)) return sendText(response, 404, isPage ? 'The page is not built yet. Run pnpm run build.' : 'Not found.')

    console.error(`Reading ${filePath} failed:`, error)
    sendText(response, 500, 'Reading the page failed.')
  }
}

const server = createServer((request, response) => {
  if (!isAllowedHost(request.headers.host, listeningPort())) {
    sendText(response, 403, 'Forbidden host.')
    return
  }

  const pathname = URL.parse(request.url ?? '/', `http://${BOARD_HOST}`)?.pathname

  if (pathname === undefined) sendText(response, 400, 'Bad address.')
  else if (pathname === '/events') streamBoardEvents(request, response)
  else if (pathname === BOARD_IDENTITY_PATH) sendBoardIdentity(response)
  else void serveDistFile(pathname, response)
})

function listeningPort(): number {
  return (server.address() as AddressInfo).port
}

function startBoard() {
  console.log(`Session board on http://${BOARD_HOST}:${listeningPort()}, reading ${progressFolder}`)
  setInterval(reread, REREAD_EVERY_MS)
  reread()
}

server.on('error', error => {
  // Two sessions can start a board at once; the one that finds the port taken leaves it to the other.
  if (!hasErrorCode(error, 'EADDRINUSE')) throw error
  console.error(`Port ${requestedPort} is already taken, so this board did not start.`)
})
server.listen(requestedPort, BOARD_HOST, startBoard)
