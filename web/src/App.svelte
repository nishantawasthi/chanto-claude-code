<script lang="ts">
  import type { SessionGroup } from '../../shared/board-session.ts'
  import { board } from './board.svelte.ts'
  import EmptyPage from './components/EmptyPage.svelte'
  import LowerSections from './components/LowerSections.svelte'
  import Masthead from './components/Masthead.svelte'
  import NeedsYou from './components/NeedsYou.svelte'
  import WorkingTable from './components/WorkingTable.svelte'
  import { alertKindOf, type Filter, needsYou } from './session-facts.ts'
  import { showAlertsOnTab } from './tab-identity.ts'

  const LOWER_GROUPS: SessionGroup[] = ['idle', 'done', 'stale']

  let activeFilter = $state<Filter>('all')

  const isShown = (group: SessionGroup) => activeFilter === 'all' || activeFilter === group
  const shownLowerGroups = $derived(LOWER_GROUPS.filter(isShown))
  const alertSessions = $derived(board.sessions.filter(needsYou))
  const isServerMissing = $derived(board.connection === 'lost' && !board.hasSessionList)

  // Task 3 of the session board plan opens the detail pane from here.
  function openSession(sessionId: string) {}

  $effect(() => {
    document.body.dataset.connection = board.connection
  })

  $effect(() => {
    showAlertsOnTab(alertSessions.map(alertKindOf))
  })
</script>

<Masthead {activeFilter} onfilter={filter => (activeFilter = filter)} />
<main class="frame board-main">
  {#if isServerMissing}
    <EmptyPage
      title="Can't reach the session board server"
      explanation="It starts at login and this page connects by itself once it runs. To start it by hand, run this in the session-board folder."
      command="npm start"
    />
  {:else if !board.hasSessionList}
    <p class="loading">Reading the sessions.</p>
  {:else if board.sessions.length === 0}
    <EmptyPage
      title="No sessions are running"
      explanation="Each Claude Code session shows up here a few seconds after it starts. This page updates by itself."
      command="claude"
    />
  {:else}
    <div class="board">
      <NeedsYou sessions={alertSessions} onopen={openSession} />
      {#if isShown('working')}
        <WorkingTable sessions={board.sessions.filter(({ group }) => group === 'working')} onopen={openSession} />
      {/if}
      {#if shownLowerGroups.length > 0}
        <LowerSections groups={shownLowerGroups} sessions={board.sessions} onopen={openSession} />
      {/if}
    </div>
  {/if}
</main>
