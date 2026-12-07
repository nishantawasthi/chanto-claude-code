// Copied from SessionEntry in types/index.d.ts in the session-progress mod; the mod lives in another repo.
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

export type SessionGroup = 'working' | 'idle' | 'done' | 'stale'

export type BoardSession = SessionEntry & { group: SessionGroup }

export type BoardMessage = { sessions: BoardSession[]; sentAtMs: number }
