import { prefersReducedMotion } from 'svelte/motion'
import { cubicOut } from 'svelte/easing'
import { crossfade, fade, fly } from 'svelte/transition'

const MOVE_MS = 340
const FADE_MS = 200
const PANE_IN_MS = 260
const PANE_OUT_MS = 180
const PANE_SHIFT_PX = 40

/** Svelte drives its transitions with the Web Animations API, which the reduced motion rule in board.css does not reach. */
export const motionMs = (durationMs: number) => (prefersReducedMotion.current ? 0 : durationMs)

export const moveMs = () => motionMs(MOVE_MS)

export const fadeMs = () => motionMs(FADE_MS)

/** The detail pane slides in from the right; switching sessions crossfades the two panes in the same place. */
export const paneEnters = (node: Element) => fly(node, { x: PANE_SHIFT_PX, duration: motionMs(PANE_IN_MS), easing: cubicOut })

export const paneLeaves = (node: Element) => fly(node, { x: PANE_SHIFT_PX, duration: motionMs(PANE_OUT_MS) })

/** A session row leaves one section and arrives in another, keyed by its session id. */
export const [sendSession, receiveSession] = crossfade({
  easing: cubicOut,
  fallback: node => fade(node, { duration: fadeMs() }),
})
