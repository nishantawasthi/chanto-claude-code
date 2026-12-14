<script lang="ts">
  import { flip } from 'svelte/animate'

  import type { BoardSession } from '../../../shared/board-session.ts'
  import { board, currentTimelineEndMs } from '../state/board.svelte.ts'
  import { moveMs, receiveSession, sendSession } from '../browser/motion.ts'
  import { lastGridlineOffset, timelineShare } from '../facts/timeline.ts'
  import ClockAxis from './ClockAxis.svelte'
  import SectionHead from './SectionHead.svelte'
  import WorkingRow from './WorkingRow.svelte'

  let { sessions, onopen }: { sessions: BoardSession[]; onopen: (sessionId: string) => void } = $props()

  const endMs = $derived(currentTimelineEndMs())
</script>

<section
  class="section section--working tone--working"
  aria-labelledby="section-working"
  style:--now-x={timelineShare(board.nowMs, endMs)}
  style:--grid-offset="{lastGridlineOffset(endMs) * 100}%"
>
  <SectionHead group="working" count={sessions.length} />
  <div class="head-row" aria-hidden="true">
    <span class="cell">Session</span>
    <span class="cell">Task and the step now</span>
    <span class="cell">Steps</span>
    <span class="cell cell-agent">Agents</span>
    <span class="cell cell-timeline"><ClockAxis /></span>
    <span class="cell cell-heard">Heard</span>
  </div>
  {#each sessions as session (session.sessionId)}
    <div
      class="row-slot"
      animate:flip={{ duration: moveMs() }}
      in:receiveSession={{ key: session.sessionId, duration: moveMs() }}
      out:sendSession={{ key: session.sessionId, duration: moveMs() }}
    >
      <WorkingRow {session} {onopen} />
    </div>
  {/each}
  {#if sessions.length === 0}
    <p class="table-empty"><span class="cell">Nothing is running right now.</span><span class="cell cell-timeline"></span></p>
  {/if}
</section>
