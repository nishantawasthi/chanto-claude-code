<script lang="ts">
  import type { BoardSession } from '../../../shared/board-session.ts'
  import { agentColoursById } from '../facts/agent-colours.ts'
  import { finishedLanesOf, recentlyFinishedAgents } from '../facts/finished-agents.ts'
  import { formatElapsedShort, nameOf } from '../facts/session-facts.ts'
  import { statusOf } from '../facts/session-status.ts'
  import { board } from '../state/board.svelte.ts'
  import { detail } from '../state/detail.svelte.ts'
  import FinishedAgentLines from './FinishedAgentLines.svelte'
  import Icon from './Icon.svelte'
  import OpenTime from './OpenTime.svelte'
  import StepLine from './StepLine.svelte'

  let { session, onopen }: { session: BoardSession; onopen: (sessionId: string) => void } = $props()

  const status = $derived(statusOf(session))
  const finishedAgents = $derived(recentlyFinishedAgents(session, board.nowMs))
</script>

<button
  class="resting-row"
  class:is-changed={board.changes[session.sessionId] !== undefined}
  class:is-selected={detail.sessionId === session.sessionId}
  data-session={session.sessionId}
  onclick={() => onopen(session.sessionId)}>
  <span class="cell">
    <span class="session-name"><span class="session-label" title={nameOf(session)}>{nameOf(session)}</span></span>
    <OpenTime {session} />
  </span>
  <span class="cell"><span class="task" class:task--none={!session.task}>{session.task || 'No task'}</span></span>
  <span class="cell">{#if session.steps.length > 0}<StepLine {session} />{/if}</span>
  <span class="cell rest tone--{status.tone}">
    <Icon symbol={status.icon} />
    <span class="rest-status">{status.title}</span>
    {#if session.lastTurn}<span>{formatElapsedShort(board.nowMs - session.lastTurn.endedAtMs)}</span>{/if}
  </span>
  <span class="cell cell-finished">
    <FinishedAgentLines lanes={finishedLanesOf(finishedAgents, 1)} colourById={agentColoursById(finishedAgents)} />
  </span>
</button>
