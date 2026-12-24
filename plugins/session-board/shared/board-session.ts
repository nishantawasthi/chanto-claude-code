// Copied from the session-progress plugin's progress file shape; a plugin install copies only its own folder.
export const STEP_STATES = ['waiting', 'active', 'review', 'fixing', 'done', 'blocked'] as const

export type StepState = (typeof STEP_STATES)[number]

export const STALE_AFTER_MS = 120_000
export const HIDDEN_AFTER_MS = 600_000

export type ProgressStep = { title: string; state: StepState }

export type RunningAgent = { id: string; agentType: string; description: string; startedAtMs: number }

export const WAIT_KINDS = ['permission', 'question'] as const

export type WaitKind = (typeof WAIT_KINDS)[number]

export type SessionEntry = {
  sessionId: string
  sessionName: string
  tmuxTarget?: string
  rexBlock?: string
  isBusy: boolean
  task?: string
  steps: ProgressStep[]
  agents: RunningAgent[]
  finishedAtMs?: number
  blockedSinceMs?: number
  waitingOn?: { kind: WaitKind; sinceMs: number }
  heartbeatAtMs: number
}

export type SessionGroup = 'working' | 'idle' | 'done' | 'stale'

export type ContextSavings = { caps: number; charactersKeptOut: number; readBacks: number }

export type BoardSession = SessionEntry & { group: SessionGroup; contextSavings?: ContextSavings }

export type BoardMessage = { sessions: BoardSession[]; sentAtMs: number }
