<script lang="ts">
  import type { BoardSession } from '../../../shared/board-session.ts'
  import { blockedStepOf, currentStepOf, formatElapsedShort, STATE_WORDS } from '../facts/session-facts.ts'
  import { board } from '../state/board.svelte.ts'
  import Icon from './Icon.svelte'

  let { session }: { session: BoardSession } = $props()

  const step = $derived(blockedStepOf(session) ?? currentStepOf(session))
</script>

{#if !session.task}
  <span class="now dim">Waiting for a task.</span>
{:else if step}
  <span class="now">
    {#if step.state === 'active'}
      <span class="mark mark--active" aria-hidden="true"></span>
    {:else}
      <Icon symbol="s-{step.state}" className="state--{step.state}" />
    {/if}
    <span class="state state--{step.state}">{STATE_WORDS[step.state]}</span>
    <span class="now-title">{step.title}</span>
    {#if session.currentStepSinceMs !== undefined && step.state !== 'blocked'}
      <span class="now-time dim">{formatElapsedShort(board.nowMs - session.currentStepSinceMs)}</span>
    {/if}
  </span>
{/if}
