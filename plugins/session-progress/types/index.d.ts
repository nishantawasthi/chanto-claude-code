export type StepState = 'waiting' | 'active' | 'review' | 'fixing' | 'done' | 'blocked'

export type ProgressStep = { title: string; state: StepState }

export type RunningAgent = { id: string; agentType: string; description: string; startedAtMs: number }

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
  heartbeatAtMs: number
}

export type NeedsYouSession = { sessionName: string; kind: 'blocked' | 'quiet' }

declare module 'claude-code' {
  interface PluginState {
    'session-progress': { entry: Shaped<SessionEntry | null>; needsYou: Shaped<NeedsYouSession[]> }
  }
}
