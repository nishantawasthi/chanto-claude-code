<script lang="ts">
  import { countOutcomes, type FinishedLanes, OUTCOME_ICONS, OUTCOME_WORDS } from '../facts/finished-agents.ts'
  import FinishedAgentLine from './FinishedAgentLine.svelte'
  import Icon from './Icon.svelte'

  let { lanes, colourById }: { lanes: FinishedLanes; colourById: Map<string, string> } = $props()

  const outcomeCounts = $derived(countOutcomes(lanes.sharedLaneAgents))
</script>

{#each lanes.ownLaneAgents as agent (agent.id)}
  <FinishedAgentLine {agent} colour={colourById.get(agent.id)} />
{/each}
{#if lanes.sharedLaneAgents.length > 0}
  <span class="shared-line">
    <span class="outcome-counts" aria-hidden="true">
      <span class="outcome-count-list" class:has-three-outcomes={outcomeCounts.length === 3}>
        {#each outcomeCounts as { outcome, count }, index (outcome)}
          <span class="outcome-count">
            <Icon symbol={OUTCOME_ICONS[outcome]} className="outcome--{outcome}" />{count} {OUTCOME_WORDS[outcome]}{index < outcomeCounts.length - 1 ? ',' : ''}
          </span>
        {/each}
      </span>
    </span>
    <span class="shared-agents">
      {#each lanes.sharedLaneAgents as agent (agent.id)}
        <span class="shared-agent">
          <FinishedAgentLine {agent} colour={colourById.get(agent.id)} />
          {#if agent.description}
            <span class="agent-desc" title={agent.description}>{agent.description}</span>
          {/if}
        </span>
      {/each}
    </span>
  </span>
{/if}
