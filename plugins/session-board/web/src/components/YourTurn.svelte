<script lang="ts">
  import { flip } from 'svelte/animate'

  import type { BoardSession } from '../../../shared/board-session.ts'
  import { moveMs, receiveSession, sendSession } from '../browser/motion.ts'
  import RestingRow from './RestingRow.svelte'
  import SectionHead from './SectionHead.svelte'

  let { sessions, onopen }: { sessions: BoardSession[]; onopen: (sessionId: string) => void } = $props()
</script>

<section class="section tone--idle" aria-labelledby="section-idle">
  <SectionHead group="idle" count={sessions.length} />
  {#if sessions.length === 0}
    <p class="section-empty">No session is waiting on you.</p>
  {:else}
    <ul class="resting-list" role="list">
      {#each sessions as session (session.sessionId)}
        <li
          animate:flip={{ duration: moveMs() }}
          in:receiveSession={{ key: session.sessionId, duration: moveMs() }}
          out:sendSession={{ key: session.sessionId, duration: moveMs() }}
        >
          <RestingRow {session} {onopen} />
        </li>
      {/each}
    </ul>
  {/if}
</section>
