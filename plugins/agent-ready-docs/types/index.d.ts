export type Handoff = { prompt: string; folder?: string }
export type OfferedHandoff = Handoff & { canRestart: boolean }

declare module 'claude-code' {
  interface PluginState {
    'agent-ready-docs': { handoff: Shaped<OfferedHandoff | null> }
  }
}
