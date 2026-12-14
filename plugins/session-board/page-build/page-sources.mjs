import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const PLUGIN_ROOT = fileURLToPath(new URL('..', import.meta.url))
const PAGE_SOURCE_FOLDER = 'web/src'
const PAGE_SOURCE_FILES = ['web/index.html', 'web/vite.config.ts', 'web/package-lock.json', 'shared/board-session.ts']
const TEST_FILE_SUFFIX = '.test.ts'

export const PAGE_SOURCES_PATH = join(PLUGIN_ROOT, 'dist', 'page-sources.json')

/**
 * @param {string} folder a path from the plugin folder, with forward slashes
 * @returns {string[]}
 */
function listFiles(folder) {
  return readdirSync(join(PLUGIN_ROOT, folder), { withFileTypes: true }).flatMap(entry => {
    const relativePath = `${folder}/${entry.name}`
    return entry.isDirectory() ? listFiles(relativePath) : [relativePath]
  })
}

// Git on Windows may check text files out with CRLF line ends, so each file is hashed with LF ends.
/** @param {string} relativePath */
function hashFile(relativePath) {
  const text = readFileSync(join(PLUGIN_ROOT, relativePath), 'utf8').replaceAll('\r\n', '\n')
  return createHash('sha256').update(text).digest('hex')
}

/**
 * The SHA-256 of each file the page build reads, keyed by its path from the plugin folder. Content, not file times,
 * because a git checkout gives every file the time of the checkout.
 * @returns {Record<string, string>}
 */
export function hashPageSources() {
  const pagePaths = [...listFiles(PAGE_SOURCE_FOLDER), ...PAGE_SOURCE_FILES].filter(path => !path.endsWith(TEST_FILE_SUFFIX)).sort()
  return Object.fromEntries(pagePaths.map(path => [path, hashFile(path)]))
}
