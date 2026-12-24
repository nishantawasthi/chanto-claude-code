<script lang="ts">
  import { prefersReducedMotion } from 'svelte/motion'

  import { type BoardSession, STALE_AFTER_MS } from '../../../shared/board-session.ts'
  import { agentColoursById } from '../facts/agent-colours.ts'
  import { board } from '../state/board.svelte.ts'
  import { detail } from '../state/detail.svelte.ts'
  import { finishedLanesOf, recentlyFinishedAgents } from '../facts/finished-agents.ts'
  import { agentIconOf, formatElapsed, formatElapsedShort, nameOf } from '../facts/session-facts.ts'
  import AgentBar from './AgentBar.svelte'
  import FinishedAgentLines from './FinishedAgentLines.svelte'
  import Icon from './Icon.svelte'
  import StepLine from './StepLine.svelte'
  import StepNow from './StepNow.svelte'

  let { session, onopen }: { session: BoardSession; onopen: (sessionId: string) => void } = $props()

  const SPINNER_FRAMES = ['·', '✢', '✳', '✶', '✻', '✽', '✻', '✶', '✳', '✢']
  const STILL_SPINNER = '✻'
  // A live session beats every few seconds, so its silence is worth showing only once it runs long.
  const HEARD_SHOWN_AFTER_MS = 30_000
  // Finished agents never push a row past this height; only running ones may.
  const CALM_LANE_COUNT = 3

  const finishedAgents = $derived(recentlyFinishedAgents(session, board.nowMs))
  const finishedLanes = $derived(finishedLanesOf(finishedAgents, CALM_LANE_COUNT - session.agents.length))
  const colourById = $derived(agentColoursById([...session.agents, ...finishedAgents]))
  const silenceMs = $derived(board.nowMs - session.heartbeatAtMs)
  const spinner = $derived(prefersReducedMotion.current ? STILL_SPINNER : SPINNER_FRAMES[board.spinnerFrame % SPINNER_FRAMES.length])
</script>

<button
  class="row"
  class:is-changed={board.changes[session.sessionId] !== undefined}
  class:is-selected={detail.sessionId === session.sessionId}
  data-session={session.sessionId}
  onclick={() => onopen(session.sessionId)}>
  <span class="cell cell-session">
    <span class="session-name"><span class="spinner" aria-hidden="true">{spinner}</span><span class="session-label" title={nameOf(session)}>{nameOf(session)}</span></span>
  </span>
  <span class="cell cell-task">
    <span class="task" class:task--none={!session.task}>{session.task || 'No task'}</span>
    <StepNow {session} />
  </span>
  <span class="cell cell-steps">
    {#if session.steps.length > 0}
      <StepLine {session} />
    {/if}
  </span>
  <span class="cell cell-agent">
    <span class="lanes">
      {#each session.agents as agent (agent.id)}
        <span class="agent-line" style:--agent={colourById.get(agent.id)}>
          <Icon symbol={agentIconOf(agent.agentType)} />
          <span class="agent-type">{agent.agentType}</span>
          <span class="timer">{formatElapsedShort(board.nowMs - agent.startedAtMs)}</span>
        </span>
      {/each}
      <FinishedAgentLines lanes={finishedLanes} {colourById} />
    </span>
  </span>
  <span class="cell cell-timeline">
    <span class="lanes">
      {#each [...session.agents, ...finishedLanes.ownLaneAgents] as agent (agent.id)}
        <span class="lane">
          <AgentBar {agent} colour={colourById.get(agent.id)} />
        </span>
      {/each}
      {#if finishedLanes.sharedLaneAgents.length > 0}
        <span class="lane">
          {#each finishedLanes.sharedLaneAgents.toReversed() as agent (agent.id)}
            <AgentBar {agent} colour={colourById.get(agent.id)} />
          {/each}
        </span>
      {/if}
    </span>
  </span>
  <span class="cell cell-heard" class:is-quiet={silenceMs > STALE_AFTER_MS}>{silenceMs > HEARD_SHOWN_AFTER_MS ? formatElapsed(silenceMs) : ''}</span>
</button>
