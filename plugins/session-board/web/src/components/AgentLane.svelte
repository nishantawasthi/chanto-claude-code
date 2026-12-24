<script lang="ts">
  import type { FinishedAgent, RunningAgent } from '../../../shared/board-session.ts'
  import { endMarksApart, OUTCOME_ICONS } from '../facts/finished-agents.ts'
  import { timelineShare } from '../facts/timeline.ts'
  import { currentTimelineEndMs } from '../state/board.svelte.ts'
  import AgentBar from './AgentBar.svelte'
  import Icon from './Icon.svelte'

  let { agents, colourById }: { agents: (RunningAgent | FinishedAgent)[]; colourById: Map<string, string> } = $props()

  const END_MARK_WIDTH_PX = 16

  let laneWidthPx = $state(0)

  const endMs = $derived(currentTimelineEndMs())
  const endMarks = $derived(
    agents.filter(agent => 'outcome' in agent).map(({ id, outcome, finishedAtMs }) => {
      const share = timelineShare(finishedAtMs, endMs)
      return { id, outcome, share, positionPx: share * laneWidthPx }
    }),
  )
</script>

<span class="lane" bind:clientWidth={laneWidthPx}>
  {#each agents.toReversed() as agent (agent.id)}
    <AgentBar {agent} colour={colourById.get(agent.id)} />
  {/each}
  {#each endMarksApart(endMarks, END_MARK_WIDTH_PX) as { id, outcome, share } (id)}
    <span class="bar-end" style:--to={share} style:width="{END_MARK_WIDTH_PX}px">
      <Icon symbol={OUTCOME_ICONS[outcome]} className="outcome--{outcome}" />
    </span>
  {/each}
</span>
