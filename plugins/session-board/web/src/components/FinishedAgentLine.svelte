<script lang="ts">
  import type { FinishedAgent } from '../../../shared/board-session.ts'
  import { OUTCOME_ICONS, OUTCOME_WORDS } from '../facts/finished-agents.ts'
  import { formatElapsedShort } from '../facts/session-facts.ts'
  import Icon from './Icon.svelte'

  let { agent, colour }: { agent: FinishedAgent; colour?: string } = $props()
</script>

<span class="agent-line is-{agent.outcome}" style:--agent={colour}>
  <Icon symbol={OUTCOME_ICONS[agent.outcome]} className="outcome--{agent.outcome}" />
  <span class="agent-type" title={agent.agentType}>{agent.agentType}</span>
  <span class="outcome-phrase outcome--{agent.outcome}">{OUTCOME_WORDS[agent.outcome]} after {formatElapsedShort(agent.finishedAtMs - agent.startedAtMs)}</span>
</span>
