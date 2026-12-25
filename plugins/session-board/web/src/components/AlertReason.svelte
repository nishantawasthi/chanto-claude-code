<script lang="ts">
  import type { BoardSession } from '../../../shared/board-session.ts'
  import { alertKindOf, currentStepOf, formatElapsed, openRequestOf } from '../facts/session-facts.ts'
  import { board } from '../state/board.svelte.ts'

  let { session }: { session: BoardSession } = $props()

  const kind = $derived(alertKindOf(session))
  const lastStep = $derived(currentStepOf(session))
</script>

{#if kind === 'quiet'}
  <strong>No word for {formatElapsed(board.nowMs - session.heartbeatAtMs)}.</strong>
  {#if lastStep}Last step: {lastStep.title}{/if}
{:else if kind === 'permission'}
  <strong>Asks for permission.</strong>
  {#if lastStep}Step: {lastStep.title}{/if}
{:else if kind === 'question'}
  <strong>Asks a question.</strong>
  {#if lastStep}Step: {lastStep.title}{/if}
{:else}
  <strong>Waits for you:</strong> {openRequestOf(session)?.ask}
{/if}
