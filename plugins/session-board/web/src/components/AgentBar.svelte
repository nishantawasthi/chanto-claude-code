<script lang="ts">
  import type { RunningAgent } from '../../../shared/board-session.ts'
  import { startsBeforeTimeline, timelineShare } from '../facts/timeline.ts'
  import { board, currentTimelineEndMs } from '../state/board.svelte.ts'

  let { agent, colour }: { agent: RunningAgent; colour?: string } = $props()

  const endMs = $derived(currentTimelineEndMs())
</script>

<span
  class="bar"
  class:is-cut={startsBeforeTimeline(agent.startedAtMs, endMs)}
  style:--agent={colour}
  style:--from={timelineShare(agent.startedAtMs, endMs)}
  style:--to={timelineShare(board.nowMs, endMs)}
></span>
