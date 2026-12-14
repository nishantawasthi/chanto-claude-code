// Claude Code writes its mod API types beside a mod only when a signed-in session loads it, so CI reads them out of the binary instead.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { zstdDecompressSync } from 'node:zlib'

const PLUGIN_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const CLAUDE_PACKAGE = join(PLUGIN_ROOT, 'node_modules', '@anthropic-ai', 'claude-code')
const TYPES_FILE = join(PLUGIN_ROOT, '.claude-plugin', 'types', 'claude-code', 'index.d.ts')
const ZSTD_FRAME_START = Buffer.from([0x28, 0xb5, 0x2f, 0xfd])
const TYPES_FIRST_LINE = Buffer.from('// Claude Code function hooks')
const FRAME_READ_BYTES = 4_000_000
const TYPES_MAX_BYTES = 64_000_000

function decompressFrame(binary: Buffer, frameStart: number) {
  try {
    return zstdDecompressSync(binary.subarray(frameStart, frameStart + FRAME_READ_BYTES), { maxOutputLength: TYPES_MAX_BYTES })
  } catch {
    // Most frames are other assets, cut short by the read window; only the types frame matters.
    return undefined
  }
}

function findModTypes(binary: Buffer) {
  for (let frameStart = binary.indexOf(ZSTD_FRAME_START); frameStart !== -1; frameStart = binary.indexOf(ZSTD_FRAME_START, frameStart + 1)) {
    const frame = decompressFrame(binary, frameStart)
    if (frame?.subarray(0, TYPES_FIRST_LINE.length).equals(TYPES_FIRST_LINE)) return frame
  }

  return undefined
}

const { version }: { version: string } = JSON.parse(readFileSync(join(CLAUDE_PACKAGE, 'package.json'), 'utf8'))
const modTypes = findModTypes(readFileSync(join(CLAUDE_PACKAGE, 'bin', 'claude.exe')))
if (modTypes === undefined) {
  console.error(`No mod API types found in the Claude Code ${version} binary.`)
  process.exit(1)
}

mkdirSync(dirname(TYPES_FILE), { recursive: true })
writeFileSync(TYPES_FILE, `// Written by Claude Code ${version}.\n${modTypes}\n`)
