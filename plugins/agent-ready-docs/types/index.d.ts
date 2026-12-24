export type Handoff = { prompt: string; folder?: string }

declare module 'claude-code' {
  interface PluginState {
    'agent-ready-docs': { handoff: Shaped<Handoff | null> }
  }
}
