<script lang="ts">
  import { flip } from 'svelte/animate'
  import { fade } from 'svelte/transition'

  import type { BoardSession } from '../../../shared/board-session.ts'
  import { board } from '../state/board.svelte.ts'
  import { detail } from '../state/detail.svelte.ts'
  import { fadeMs, moveMs } from '../browser/motion.ts'
  import { ALERT_ICONS, alertKindOf, formatElapsedShort, GROUP_TITLES, nameOf, waitSinceMsOf } from '../facts/session-facts.ts'
  import AlertReason from './AlertReason.svelte'
  import Icon from './Icon.svelte'
  import OpenTime from './OpenTime.svelte'

  let { sessions, onopen }: { sessions: BoardSession[]; onopen: (sessionId: string) => void } = $props()

  const isAnswerAwaited = $derived(sessions.some(session => alertKindOf(session) !== 'quiet'))
</script>

{#if sessions.length > 0}
  <section class="attention" class:tone--blocked={isAnswerAwaited} class:tone--stale={!isAnswerAwaited} aria-labelledby="section-attention">
    <h2 class="section-head" id="section-attention">
      <Icon symbol="i-alarm" />
      <span class="section-name">Needs you</span>
      <span class="section-count">{sessions.length}</span>
    </h2>
    <ul class="attention-list" role="list">
      {#each sessions as session (session.sessionId)}
        {@const kind = alertKindOf(session)}
        {@const waitSinceMs = waitSinceMsOf(session)}
        <li animate:flip={{ duration: moveMs() }} transition:fade={{ duration: fadeMs() }}>
          <button
            class="alert alert--{kind}"
            class:is-changed={board.changes[session.sessionId] !== undefined}
            class:is-selected={detail.sessionId === session.sessionId}
            data-session={session.sessionId}
            onclick={() => onopen(session.sessionId)}>
            <Icon symbol={ALERT_ICONS[kind]} />
            <span class="alert-name">{nameOf(session)} <OpenTime {session} /></span>
            <span class="alert-when">
              {#if waitSinceMs !== undefined}
                {formatElapsedShort(board.nowMs - waitSinceMs)}
              {:else if session.group !== 'idle'}
                {GROUP_TITLES[session.group]}
              {/if}
            </span>
            <span class="alert-text"><AlertReason {session} /></span>
          </button>
        </li>
      {/each}
    </ul>
  </section>
{/if}
