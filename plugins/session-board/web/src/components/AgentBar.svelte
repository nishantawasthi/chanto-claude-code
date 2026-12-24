<script lang="ts">
  import type { FinishedAgent, RunningAgent } from '../../../shared/board-session.ts'
  import { OUTCOME_ICONS } from '../facts/finished-agents.ts'
  import { startsBeforeTimeline, timelineShare } from '../facts/timeline.ts'
  import { board, currentTimelineEndMs } from '../state/board.svelte.ts'
  import Icon from './Icon.svelte'

  let { agent, colour }: { agent: RunningAgent | FinishedAgent; colour?: string } = $props()

  const endMs = $derived(currentTimelineEndMs())
  const outcome = $derived('outcome' in agent ? agent.outcome : undefined)
  const toShare = $derived(timelineShare('outcome' in agent ? agent.finishedAtMs : board.nowMs, endMs))
</script>

<span
  class="bar {outcome ? `is-${outcome}` : ''}"
  class:is-cut={startsBeforeTimeline(agent.startedAtMs, endMs)}
  style:--agent={colour}
  style:--from={timelineShare(agent.startedAtMs, endMs)}
  style:--to={toShare}
></span>
{#if outcome}
  <span class="bar-end" style:--to={toShare}><Icon symbol={OUTCOME_ICONS[outcome]} className="outcome--{outcome}" /></span>
{/if}
