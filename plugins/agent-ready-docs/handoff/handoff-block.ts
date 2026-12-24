import type { Handoff } from '../types'

const HANDOFF_BLOCK = /^```handoff(?:[ \t]+(?<folder>\S.*?))?[ \t]*\n(?<prompt>[\s\S]*?)\n```[ \t]*$/gm

export function findHandoff(answer: string): Handoff | undefined {
  const lastBlock = [...answer.replaceAll('\r\n', '\n').matchAll(HANDOFF_BLOCK)].at(-1)
  const { prompt, folder } = lastBlock?.groups ?? {}
  if (!prompt) return undefined

  return folder ? { prompt, folder } : { prompt }
}
