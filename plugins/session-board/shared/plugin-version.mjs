import { readFileSync } from 'node:fs'

const MANIFEST_URL = new URL('../.claude-plugin/plugin.json', import.meta.url)

/** @returns {string} */
export function readPluginVersion() {
  const manifest = JSON.parse(readFileSync(MANIFEST_URL, 'utf8'))
  return manifest.version
}
