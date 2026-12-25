export type Explanation = { key: string; name: string; request: string }

declare module 'claude-code' {
  interface PluginState {
    'clear-replies': { hasReplyToExplain: Shaped<boolean> }
  }
}
