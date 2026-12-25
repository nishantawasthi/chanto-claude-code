// Copied from the session-progress plugin's progress file shape; a plugin install copies only its own folder.
export const STEP_STATES = ['waiting', 'active', 'review', 'fixing', 'done', 'blocked'] as const

export type StepState = (typeof STEP_STATES)[number]

export const STALE_AFTER_MS = 120_000
export const HIDDEN_AFTER_MS = 600_000

export type ProgressStep = { title: string; state: StepState }

export type RunningAgent = { id: string; agentType: string; description: string; startedAtMs: number }

export const AGENT_OUTCOMES = ['completed', 'failed', 'stopped'] as const

export type AgentOutcome = (typeof AGENT_OUTCOMES)[number]

export type FinishedAgent = RunningAgent & { finishedAtMs: number; outcome: AgentOutcome }

export type WaitKind = 'permission' | 'question'

export type SessionEntry = {
  sessionId: string
  sessionName: string
  tmuxTarget?: string
  rexBlock?: string
  isBusy: boolean
  task?: string
  steps: ProgressStep[]
  agents: RunningAgent[]
  finishedAgents?: FinishedAgent[]
  finishedAtMs?: number
  startedAtMs?: number
  currentStepSinceMs?: number
  blockedSinceMs?: number
  waitingOn?: { kind: WaitKind; sinceMs: number }
  needsYou?: { ask: string; sinceMs: number }
  lastTurn?: { endedAtMs: number; isAnswered: boolean }
  heartbeatAtMs: number
}

export type SessionGroup = 'working' | 'idle' | 'done' | 'stale'

export type ContextSavings = { caps: number; charactersKeptOut: number; readBacks: number }

export type BoardSession = SessionEntry & { group: SessionGroup; contextSavings?: ContextSavings }

export type BoardMessage = { sessions: BoardSession[]; sentAtMs: number }
