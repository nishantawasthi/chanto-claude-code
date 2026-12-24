<script lang="ts">
  import { countOutcomes, type FinishedLanes, OUTCOME_ICONS, OUTCOME_WORDS } from '../facts/finished-agents.ts'
  import FinishedAgentLine from './FinishedAgentLine.svelte'
  import Icon from './Icon.svelte'

  let { lanes, colourById }: { lanes: FinishedLanes; colourById: Map<string, string> } = $props()
</script>

{#each lanes.ownLaneAgents as agent (agent.id)}
  <FinishedAgentLine {agent} colour={colourById.get(agent.id)} />
{/each}
{#if lanes.sharedLaneAgents.length > 0}
  <span class="shared-line">
    {#each countOutcomes(lanes.sharedLaneAgents) as { outcome, count }, index (outcome)}
      <span class="outcome-count" aria-hidden="true">
        <Icon symbol={OUTCOME_ICONS[outcome]} className="outcome--{outcome}" />
        <span>{count}{index === 0 ? ` ${OUTCOME_WORDS[outcome]}` : ''}</span>
      </span>
    {/each}
    <span class="shared-agents">
      {#each lanes.sharedLaneAgents as agent (agent.id)}
        <FinishedAgentLine {agent} colour={colourById.get(agent.id)} />
      {/each}
    </span>
  </span>
{/if}
