<script lang="ts">
  import type { BoardSession } from '../../../shared/board-session.ts'
  import { board, currentTimelineEndMs } from '../state/board.svelte.ts'
  import { paneEnters, paneLeaves } from '../browser/motion.ts'
  import { currentStepOf, formatClock, formatElapsed, formatElapsedShort, contextSavingsLine, nameOf, needsYou, openMsOf, STATE_WORDS } from '../facts/session-facts.ts'
  import { statusOf } from '../facts/session-status.ts'
  import { lastGridlineOffset, timelineShare } from '../facts/timeline.ts'
  import AlertReason from './AlertReason.svelte'
  import Icon from './Icon.svelte'
  import PaneAgents from './PaneAgents.svelte'
  import StepLine from './StepLine.svelte'

  let { session, onclose }: { session: BoardSession; onclose: () => void } = $props()

  const taskHeadingId = $derived(`pane-task-${session.sessionId}`)
  const currentStep = $derived(currentStepOf(session))
  const status = $derived(statusOf(session))
  const lastTurn = $derived(session.group === 'working' ? undefined : session.lastTurn)
  const endMs = $derived(currentTimelineEndMs())
  const isStale = $derived(session.group === 'stale')
  const openMs = $derived(openMsOf(session, board.nowMs))

  const focusOnOpen = (closeButton: HTMLButtonElement) => closeButton.focus()
</script>

<aside
  class="pane tone--{status.tone}"
  aria-labelledby={taskHeadingId}
  style:--now-x={timelineShare(board.nowMs, endMs)}
  style:--grid-offset="{lastGridlineOffset(endMs) * 100}%"
  in:paneEnters|global
  out:paneLeaves|global
>
  <div class="pane-bar">
    <Icon symbol={status.icon} />
    <span class="pane-group">{status.title}</span>
    <span class="dim">{nameOf(session)}</span>
    <button class="pane-close" onclick={onclose} {@attach focusOnOpen}>Close <kbd>Esc</kbd></button>
  </div>

  {#if needsYou(session)}
    <p class="pane-reason"><AlertReason {session} /></p>
  {/if}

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

  <PaneAgents {session} />

  <h3 class="pane-title">Session</h3>
  <dl class="pane-facts">
    {#if openMs !== undefined}
      <dt>Open for</dt>
      <dd>{formatElapsedShort(openMs)}</dd>
    {/if}
    <dt>Last heard</dt>
    <dd class:heard--stale={isStale}>{formatElapsed(board.nowMs - session.heartbeatAtMs)} ago</dd>
    {#if session.finishedAtMs}
      <dt>Finished</dt>
      <dd>at {formatClock(session.finishedAtMs)}</dd>
    {/if}
    {#if lastTurn}
      <dt>Last turn</dt>
      <dd>{lastTurn.isAnswered ? 'answered' : 'stopped'} {formatElapsed(board.nowMs - lastTurn.endedAtMs)} ago</dd>
    {/if}
    <dt>Session id</dt>
    <dd>{session.sessionId}</dd>
  </dl>
  {#if session.contextSavings}
    <p class="pane-note">{contextSavingsLine(session.contextSavings)}</p>
  {/if}
</aside>
