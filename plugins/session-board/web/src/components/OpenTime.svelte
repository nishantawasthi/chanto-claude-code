<script lang="ts">
  import type { BoardSession } from '../../../shared/board-session.ts'
  import { formatElapsedShort, openMsOf } from '../facts/session-facts.ts'
  import { board } from '../state/board.svelte.ts'

  let { session }: { session: BoardSession } = $props()

  const openMs = $derived(openMsOf(session, board.nowMs))
</script>

{#if openMs !== undefined}
  <span class="open-time">open {formatElapsedShort(openMs)}</span>
{/if}
