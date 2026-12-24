<script lang="ts">
  import type { BoardSession, FinishedAgent, RunningAgent } from '../../../shared/board-session.ts'
  import { agentColoursById } from '../facts/agent-colours.ts'
  import { OUTCOME_ICONS, OUTCOME_WORDS, recentlyFinishedAgents } from '../facts/finished-agents.ts'
  import { agentIconOf, formatClock, formatElapsed } from '../facts/session-facts.ts'
  import { board } from '../state/board.svelte.ts'
  import AgentBar from './AgentBar.svelte'
  import ClockAxis from './ClockAxis.svelte'
  import Icon from './Icon.svelte'

  let { session }: { session: BoardSession } = $props()

  const isStale = $derived(session.group === 'stale')
  const runningAgents = $derived(isStale ? [] : session.agents)
  const finishedAgents = $derived(recentlyFinishedAgents(session, board.nowMs))
  const agents = $derived<(RunningAgent | FinishedAgent)[]>([...runningAgents, ...finishedAgents])
  const colourById = $derived(agentColoursById(agents))
</script>

<h3 class="pane-title">Agents</h3>
{#if isStale}
  <p class="pane-note">This session went quiet, so its agents are not shown as running.</p>
{:else if agents.length === 0}
  <p class="pane-note">No agents running.</p>
{/if}
{#if agents.length > 0}
  <ul class="pane-agents" role="list">
    {#each agents as agent (agent.id)}
      <li class="pane-agent" style:--agent={colourById.get(agent.id)}>
        <span class="agent-type"><Icon symbol={agentIconOf(agent.agentType)} />{agent.agentType}</span>
        {#if 'outcome' in agent}
          <span class="pane-outcome outcome--{agent.outcome}">
            <Icon symbol={OUTCOME_ICONS[agent.outcome]} className="outcome--{agent.outcome}" />
            {OUTCOME_WORDS[agent.outcome]} after {formatElapsed(agent.finishedAtMs - agent.startedAtMs)}
          </span>
        {:else}
          <span class="timer">{formatElapsed(board.nowMs - agent.startedAtMs)}</span>
        {/if}
        <span class="agent-desc">{agent.description}</span>
        <span class="started">
          started at {formatClock(agent.startedAtMs)}{'outcome' in agent ? `, ended at ${formatClock(agent.finishedAtMs)}` : ''}
        </span>
        <span class="lane">
          <AgentBar {agent} colour={colourById.get(agent.id)} />
        </span>
      </li>
    {/each}
  </ul>
  <p class="pane-axis" aria-hidden="true"><ClockAxis /></p>
{/if}
