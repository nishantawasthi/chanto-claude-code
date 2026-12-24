import type { Handoff } from '../types'

const HANDOFF_BLOCK = /^```handoff(?:[ \t]+(?<folder>\S.*?))?[ \t]*\r?\n(?<prompt>[\s\S]*?)\r?\n```[ \t]*$/gm

export function findHandoff(answer: string): Handoff | undefined {
  const lastBlock = [...answer.matchAll(HANDOFF_BLOCK)].at(-1)
  const { prompt, folder } = lastBlock?.groups ?? {}
  if (!prompt) return undefined

  return folder ? { prompt, folder } : { prompt }
}
