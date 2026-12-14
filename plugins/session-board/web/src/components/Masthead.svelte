<script lang="ts">
  import { untrack } from 'svelte'

  import { board } from '../state/board.svelte.ts'
  import { type Filter, formatClock } from '../facts/session-facts.ts'
  import Icon from './Icon.svelte'

  let { activeFilter, onfilter }: { activeFilter: Filter; onfilter: (filter: Filter) => void } = $props()

  const FILTER_TITLES: Record<Filter, string> = { all: 'All', working: 'Working', idle: 'Idle', done: 'Done', stale: 'Gone quiet' }
  const FILTERS = Object.keys(FILTER_TITLES) as Filter[]

  const countOf = (filter: Filter) => (filter === 'all' ? board.sessions.length : board.sessions.filter(({ group }) => group === filter).length)

  const statusText = $derived.by(() => {
    if (board.connection === 'live') return 'Live'
    if (board.connection === 'connecting') return 'Connecting'
    return board.hasSessionList ? `Lost the server. As of ${formatClock(board.nowMs)}. Reconnecting` : 'No server'
  })

  // A count drawn again because it changed bumps; the counts of the first message stay still.
  function bumpUnlessFirst(countLabel: HTMLElement) {
    if (untrack(() => board.messageCount) > 1) countLabel.classList.add('is-bumped')
  }
</script>

<header class="masthead frame">
  <h1>Sessions</h1>
  <div class="filters" role="group" aria-label="Show sessions">
    {#each FILTERS as filter (filter)}
      <button class="filter tone--{filter}" aria-pressed={activeFilter === filter} onclick={() => onfilter(filter)}>
        <Icon symbol="i-{filter}" />{FILTER_TITLES[filter]}
        {#if board.hasSessionList}
          {#key countOf(filter)}
            <span class="filter-count" {@attach bumpUnlessFirst}>{countOf(filter)}</span>
          {/key}
        {/if}
      </button>
    {/each}
  </div>
  <p class="connection" role="status">{statusText}</p>
</header>
