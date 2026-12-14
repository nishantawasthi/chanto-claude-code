<script lang="ts">
  import type { SessionGroup } from '../../../shared/board-session.ts'
  import { GROUP_TITLES } from '../facts/session-facts.ts'
  import Icon from './Icon.svelte'

  let { group, count }: { group: SessionGroup; count: number } = $props()
</script>

<h2 class="section-head" id="section-{group}">
  <Icon symbol="i-{group}" />
  <span class="section-name">{GROUP_TITLES[group]}</span>
  <span class="section-count">{count}</span>
</h2>
