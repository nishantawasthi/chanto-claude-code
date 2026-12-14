import { readFileSync } from 'node:fs'

const MANIFEST_URL = new URL('../.claude-plugin/plugin.json', import.meta.url)

export function readPluginVersion(): string {
  const manifest: { version: string } = JSON.parse(readFileSync(MANIFEST_URL, 'utf8'))
  return manifest.version
}
