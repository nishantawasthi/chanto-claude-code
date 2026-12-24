<script lang="ts">
  import type { FinishedAgent } from '../../../shared/board-session.ts'
  import { OUTCOME_ICONS, OUTCOME_WORDS } from '../facts/finished-agents.ts'
  import { formatElapsedShort } from '../facts/session-facts.ts'
  import Icon from './Icon.svelte'

  let { agent, colour }: { agent: FinishedAgent; colour?: string } = $props()
</script>

<span class="agent-line is-{agent.outcome}" style:--agent={colour}>
  <Icon symbol={OUTCOME_ICONS[agent.outcome]} className="outcome--{agent.outcome}" />
  <span class="agent-type">{agent.agentType}</span>
  <span class="ran">{formatElapsedShort(agent.finishedAtMs - agent.startedAtMs)}</span>
  <span class="outcome-word outcome--{agent.outcome}">{OUTCOME_WORDS[agent.outcome]}</span>
</span>
