<script lang="ts">
  import type { FinishedAgent, RunningAgent } from '../../../shared/board-session.ts'
  import { startsBeforeTimeline, timelineShare } from '../facts/timeline.ts'
  import { board, currentTimelineEndMs } from '../state/board.svelte.ts'

  let { agent, colour }: { agent: RunningAgent | FinishedAgent; colour?: string } = $props()

  const endMs = $derived(currentTimelineEndMs())
  const outcome = $derived('outcome' in agent ? agent.outcome : undefined)
</script>

<span
  class="bar {outcome ? `is-${outcome}` : ''}"
  class:is-cut={startsBeforeTimeline(agent.startedAtMs, endMs)}
  style:--agent={colour}
  style:--from={timelineShare(agent.startedAtMs, endMs)}
  style:--to={timelineShare('outcome' in agent ? agent.finishedAtMs : board.nowMs, endMs)}
></span>
