const WAITING_SHELL = /^-?(?:\S*\/)?(?:zsh|bash|fish|sh)(?: (?:-[il]+|--login|--interactive))*$/

type NewSession = { folder: string; handoffKey: string }

function quoteForShell(text: string): string {
  return `'${text.replaceAll("'", String.raw`'\''`)}'`
}

export function isWaitingShell(commandLine: string): boolean {
  return WAITING_SHELL.test(commandLine.trim())
}

export function restartCommand({ folder, handoffKey }: NewSession): string {
  return `cd ${quoteForShell(folder)} && AGENT_READY_DOCS_HANDOFF_KEY=${handoffKey} claude`
}
