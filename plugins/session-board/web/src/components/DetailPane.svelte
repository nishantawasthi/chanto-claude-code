<script lang="ts">
  import type { BoardSession } from '../../../shared/board-session.ts'
  import { agentColours } from '../facts/agent-colours.ts'
  import { board, currentTimelineEndMs } from '../state/board.svelte.ts'
  import { paneEnters, paneLeaves } from '../browser/motion.ts'
  import { agentIconOf, currentStepOf, formatClock, formatElapsed, GROUP_TITLES, contextSavingsLine, nameOf, STATE_WORDS } from '../facts/session-facts.ts'
  import { lastGridlineOffset, startsBeforeTimeline, timelineShare } from '../facts/timeline.ts'
  import ClockAxis from './ClockAxis.svelte'
  import Icon from './Icon.svelte'
  import StepLine from './StepLine.svelte'

  let { session, onclose }: { session: BoardSession; onclose: () => void } = $props()

  const taskHeadingId = $derived(`pane-task-${session.sessionId}`)
  const currentStep = $derived(currentStepOf(session))
  const colours = $derived(agentColours(session.agents.map(({ agentType }) => agentType)))
  const endMs = $derived(currentTimelineEndMs())
  const isStale = $derived(session.group === 'stale')

  const focusOnOpen = (closeButton: HTMLButtonElement) => closeButton.focus()
</script>

<aside
  class="pane tone--{session.group}"
  aria-labelledby={taskHeadingId}
  style:--now-x={timelineShare(board.nowMs, endMs)}
  style:--grid-offset="{lastGridlineOffset(endMs) * 100}%"
  in:paneEnters|global
  out:paneLeaves|global
>
  <div class="pane-bar">
    <Icon symbol="i-{session.group}" />
    <span class="pane-group">{GROUP_TITLES[session.group]}</span>
    <span class="dim">{nameOf(session)}</span>
    <button class="pane-close" onclick={onclose} {@attach focusOnOpen}>Close <kbd>Esc</kbd></button>
  </div>

  {#if session.task}
    <h2 class="pane-task" id={taskHeadingId}>{session.task}</h2>
    {#if session.steps.length > 0}
      <div class="pane-progress"><StepLine {session} /></div>
      <h3 class="pane-title">Steps</h3>
      <ol class="stops" role="list">
        {#each session.steps as step, index}
          {@const isCurrent = step === currentStep}
          <li class="stop stop--{step.state}" class:is-current={isCurrent} aria-current={isCurrent ? 'step' : undefined}>
            <span class="step-number">{index + 1}</span>
            {#if step.state === 'active'}
              <span class="mark mark--active" aria-hidden="true"></span>
            {:else}
              <Icon symbol="s-{step.state}" className="state--{step.state}" />
            {/if}
            <span class="step-title">{step.title}</span>
            <span class="state state--{step.state}">{STATE_WORDS[step.state]}</span>
          </li>
        {/each}
      </ol>
    {/if}
  {:else}
    <h2 class="pane-task task--none" id={taskHeadingId}>No task</h2>
    <p class="pane-note">This session has no task open. When it starts one, its steps show here.</p>
  {/if}

  <h3 class="pane-title">Agents</h3>
  {#if isStale}
    <p class="pane-note">This session went quiet, so its agents are not shown as running.</p>
  {:else if session.agents.length === 0}
    <p class="pane-note">No agents running.</p>
  {:else}
    <ul class="pane-agents" role="list">
      {#each session.agents as agent, index (agent.id)}
        <li class="pane-agent" style:--agent={colours[index]}>
          <span class="agent-type"><Icon symbol={agentIconOf(agent.agentType)} />{agent.agentType}</span>
          <span class="timer">{formatElapsed(board.nowMs - agent.startedAtMs)}</span>
          <span class="agent-desc">{agent.description}</span>
          <span class="started">started at {formatClock(agent.startedAtMs)}</span>
          <span class="lane">
            <span class="bar" class:is-cut={startsBeforeTimeline(agent.startedAtMs, endMs)} style:--from={timelineShare(agent.startedAtMs, endMs)} style:--to={timelineShare(board.nowMs, endMs)}></span>
          </span>
        </li>
      {/each}
    </ul>
    <p class="pane-axis" aria-hidden="true"><ClockAxis /></p>
  {/if}

  <h3 class="pane-title">Session</h3>
  <dl class="pane-facts">
    <dt>Last heard</dt>
    <dd class:heard--stale={isStale}>{formatElapsed(board.nowMs - session.heartbeatAtMs)} ago</dd>
    {#if session.finishedAtMs}
      <dt>Finished</dt>
      <dd>at {formatClock(session.finishedAtMs)}</dd>
    {/if}
    <dt>Session id</dt>
    <dd>{session.sessionId}</dd>
  </dl>
  {#if session.contextSavings}
    <p class="pane-note">{contextSavingsLine(session.contextSavings)}</p>
  {/if}
</aside>
