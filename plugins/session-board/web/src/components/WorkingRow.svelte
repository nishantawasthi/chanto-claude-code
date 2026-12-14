<script lang="ts">
  import { prefersReducedMotion } from 'svelte/motion'

  import { type BoardSession, STALE_AFTER_MS } from '../../../shared/board-session.ts'
  import { agentColours } from '../facts/agent-colours.ts'
  import { board, currentTimelineEndMs } from '../state/board.svelte.ts'
  import { detail } from '../state/detail.svelte.ts'
  import { agentIconOf, formatElapsed, formatElapsedShort, nameOf } from '../facts/session-facts.ts'
  import { startsBeforeTimeline, timelineShare } from '../facts/timeline.ts'
  import Icon from './Icon.svelte'
  import StepLine from './StepLine.svelte'
  import StepNow from './StepNow.svelte'

  let { session, onopen }: { session: BoardSession; onopen: (sessionId: string) => void } = $props()

  const SPINNER_FRAMES = ['·', '✢', '✳', '✶', '✻', '✽', '✻', '✶', '✳', '✢']
  const STILL_SPINNER = '✻'
  // A live session beats every few seconds, so its silence is worth showing only once it runs long.
  const HEARD_SHOWN_AFTER_MS = 30_000

  const colours = $derived(agentColours(session.agents.map(({ agentType }) => agentType)))
  const endMs = $derived(currentTimelineEndMs())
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
      {#each session.agents as agent, index (agent.id)}
        <span class="agent-line" style:--agent={colours[index]}>
          <Icon symbol={agentIconOf(agent.agentType)} />
          <span class="agent-type">{agent.agentType}</span>
          <span class="timer">{formatElapsedShort(board.nowMs - agent.startedAtMs)}</span>
        </span>
      {/each}
    </span>
  </span>
  <span class="cell cell-timeline">
    <span class="lanes">
      {#each session.agents as agent, index (agent.id)}
        <span class="lane">
          <span class="bar" class:is-cut={startsBeforeTimeline(agent.startedAtMs, endMs)} style:--agent={colours[index]} style:--from={timelineShare(agent.startedAtMs, endMs)} style:--to={timelineShare(board.nowMs, endMs)}></span>
        </span>
      {/each}
    </span>
  </span>
  <span class="cell cell-heard" class:is-quiet={silenceMs > STALE_AFTER_MS}>{silenceMs > HEARD_SHOWN_AFTER_MS ? formatElapsed(silenceMs) : ''}</span>
</button>
