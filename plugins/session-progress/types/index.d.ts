export type StepState = 'waiting' | 'active' | 'review' | 'fixing' | 'done' | 'blocked'

export type ProgressStep = { title: string; state: StepState }

export type RunningAgent = { id: string; agentType: string; description: string; startedAtMs: number }

export type FinishedAgent = RunningAgent & { finishedAtMs: number; outcome: 'completed' | 'failed' | 'stopped' }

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
  blockedSinceMs?: number
  waitingOn?: { kind: WaitKind; sinceMs: number }
  lastTurn?: { endedAtMs: number; isAnswered: boolean }
  heartbeatAtMs: number
}

export type NeedsYouSession = { sessionName: string; sinceMs?: number } & (
  | { kind: WaitKind | 'quiet' }
  | { kind: 'blocked'; stepTitle: string }
)

declare module 'claude-code' {
  interface PluginState {
    'session-progress': { entry: Shaped<SessionEntry | null>; needsYou: Shaped<NeedsYouSession[]> }
  }
}
