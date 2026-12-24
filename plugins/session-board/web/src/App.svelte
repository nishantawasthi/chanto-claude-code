<script lang="ts">
  import type { BoardSession, SessionGroup } from '../../shared/board-session.ts'
  import { board } from './state/board.svelte.ts'
  import DetailPane from './components/DetailPane.svelte'
  import EmptyPage from './components/EmptyPage.svelte'
  import LowerSections from './components/LowerSections.svelte'
  import Masthead from './components/Masthead.svelte'
  import NeedsYou from './components/NeedsYou.svelte'
  import WorkingTable from './components/WorkingTable.svelte'
  import { closeDetail, closeGoneDetail, detail, openDetail } from './state/detail.svelte.ts'
  import { alertKindOf, waitsOnAnswerFirst, type Filter, needsYou } from './facts/session-facts.ts'
  import { showAlertsOnTab } from './browser/tab-identity.ts'

  const LOWER_GROUPS: SessionGroup[] = ['idle', 'done', 'stale']
  // The mod writes without a rename, so one read can miss a half written file; the next reread, 5 seconds on, finds it again.
  const GONE_AFTER_MS = 6_000

  let activeFilter = $state<Filter>('all')

  const isShown = (group: SessionGroup) => activeFilter === 'all' || activeFilter === group
  const shownLowerGroups = $derived(LOWER_GROUPS.filter(isShown))
  const alertSessions = $derived(waitsOnAnswerFirst(board.sessions.filter(needsYou)))
  const isServerMissing = $derived(board.connection === 'lost' && !board.hasSessionList)

  const liveDetailSession = $derived(board.sessions.find(({ sessionId }) => sessionId === detail.sessionId))
  let lastSeenDetailSession: BoardSession | undefined
  const detailSession = $derived.by(() => {
    if (liveDetailSession) lastSeenDetailSession = liveDetailSession
    return lastSeenDetailSession?.sessionId === detail.sessionId ? lastSeenDetailSession : undefined
  })

  function closeOnEscape({ key }: KeyboardEvent) {
    if (key === 'Escape') closeDetail()
  }

  $effect(() => {
    const isGoneFromFeed = detailSession !== undefined && liveDetailSession === undefined && board.connection === 'live'
    if (!isGoneFromFeed) return

    const goneSession = detailSession
    const goneTimer = setTimeout(() => closeGoneDetail(goneSession), GONE_AFTER_MS)
    return () => clearTimeout(goneTimer)
  })

  $effect(() => {
    document.body.dataset.connection = board.connection
  })

  $effect(() => {
    showAlertsOnTab(alertSessions.map(alertKindOf))
  })
</script>

<svelte:window onkeydown={closeOnEscape} />

<Masthead {activeFilter} onfilter={filter => (activeFilter = filter)} />
<main class="frame board-main">
  {#if isServerMissing}
    <EmptyPage
      title="Can't reach the session board server"
      explanation="Start it from any Claude Code session with this command, or run /session-board:autostart on to start it with each new session. This page connects by itself once it runs."
      command="/session-board:board"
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
      <NeedsYou sessions={alertSessions} onopen={openDetail} />
      {#if isShown('working')}
        <WorkingTable sessions={board.sessions.filter(({ group }) => group === 'working')} onopen={openDetail} />
      {/if}
      {#if shownLowerGroups.length > 0}
        <LowerSections groups={shownLowerGroups} sessions={board.sessions} onopen={openDetail} />
      {/if}
    </div>
  {/if}
</main>
{#key detail.sessionId}
  {#if detailSession}
    <DetailPane session={detailSession} onclose={closeDetail} />
  {/if}
{/key}
<p class="pane-notice" role="status">{detail.goneNotice}</p>
