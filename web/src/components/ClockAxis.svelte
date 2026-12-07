<script lang="ts">
  import { board, currentTimelineEndMs, isFrozen } from '../board.svelte.ts'
  import { formatClock } from '../session-facts.ts'
  import { isHalfHour, labelledQuarterHoursOn, timelineShare } from '../timeline.ts'

  const endMs = $derived(currentTimelineEndMs())
</script>

<span class="axis">
  {#each labelledQuarterHoursOn(endMs, board.nowMs) as quarterMs (quarterMs)}
    <span class:is-minor={!isHalfHour(quarterMs)} style:--at={timelineShare(quarterMs, endMs)}>{formatClock(quarterMs)}</span>
  {/each}
</span>
<span class="now-tag">{isFrozen() ? formatClock(board.nowMs) : 'now'}</span>
