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
  startedAtMs?: number
  currentStepSinceMs?: number
  needsYou?: { ask: string; sinceMs: number }
  waitingOn?: { kind: WaitKind; sinceMs: number }
  lastTurn?: { endedAtMs: number; isAnswered: boolean }
  heartbeatAtMs: number
}

export type OpenNeed = { sinceMs?: number } & ({ kind: WaitKind } | { kind: 'request'; ask: string })

export type NeedsYouSession = { sessionName: string } & (OpenNeed | { kind: 'quiet'; sinceMs: number })

declare module 'claude-code' {
  interface PluginState {
    'session-progress': { entry: Shaped<SessionEntry | null>; needsYou: Shaped<NeedsYouSession[]> }
  }
}
