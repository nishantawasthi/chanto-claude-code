import { prefersReducedMotion } from 'svelte/motion'
import { cubicOut } from 'svelte/easing'
import { crossfade, fade } from 'svelte/transition'

const MOVE_MS = 340
const FADE_MS = 200

/** Svelte drives its transitions with the Web Animations API, which the reduced motion rule in board.css does not reach. */
export const motionMs = (durationMs: number) => (prefersReducedMotion.current ? 0 : durationMs)

export const moveMs = () => motionMs(MOVE_MS)

export const fadeMs = () => motionMs(FADE_MS)

/** A session row leaves one section and arrives in another, keyed by its session id. */
export const [sendSession, receiveSession] = crossfade({
  easing: cubicOut,
  fallback: node => fade(node, { duration: fadeMs() }),
})
