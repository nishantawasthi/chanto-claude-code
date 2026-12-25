import { spawnSync } from 'node:child_process'
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'

const PLUGIN_FOLDER = join(import.meta.dirname, '..')
const FOLDERS_LEFT_OUT = new Set(['node_modules', 'results'])

function copyPluginWithStyleOn(copyFolder: string): void {
  cpSync(PLUGIN_FOLDER, copyFolder, {
    recursive: true,
    filter: copiedPath => !FOLDERS_LEFT_OUT.has(basename(copiedPath)),
  })

  const stylePath = join(copyFolder, 'output-styles', 'clear-replies.md')
  const style = readFileSync(stylePath, 'utf8')
  writeFileSync(stylePath, style.replace(/^---\r?\n/, frontmatterStart => `${frontmatterStart}force-for-plugin: true\n`))
}

const copyFolder = mkdtempSync(join(tmpdir(), 'clear-replies-eval-'))

try {
  copyPluginWithStyleOn(copyFolder)

  const { status, error } = spawnSync(
    'claude',
    [
      'plugin', 'eval', copyFolder,
      '--trust-plugin', '--no-publish',
      '--output-dir', join(import.meta.dirname, 'results'),
      ...process.argv.slice(2),
    ],
    { stdio: 'inherit', shell: process.platform === 'win32' },
  )

  if (error) throw error
  process.exitCode = status ?? 1
} finally {
  rmSync(copyFolder, { recursive: true, force: true })
}
