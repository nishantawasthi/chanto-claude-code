<script lang="ts">
  import { flip } from 'svelte/animate'

  import type { BoardSession, SessionGroup } from '../../../shared/board-session.ts'
  import { moveMs, receiveSession, sendSession } from '../browser/motion.ts'
  import { waitsOnAnswerFirst } from '../facts/session-facts.ts'
  import SectionHead from './SectionHead.svelte'
  import SessionEntry from './SessionEntry.svelte'

  let { groups, sessions, onopen }: { groups: SessionGroup[]; sessions: BoardSession[]; onopen: (sessionId: string) => void } = $props()

  const EMPTY_SECTION_TEXT: Partial<Record<SessionGroup, string>> = {
    idle: 'No session is waiting on you.',
    done: 'No finished tasks yet.',
    stale: 'Every session is in touch.',
  }
</script>

<div class="lower" class:lower--single={groups.length === 1}>
  {#each groups as group (group)}
    {@const groupSessions = waitsOnAnswerFirst(sessions.filter(session => session.group === group))}
    <section class="section section--{group} tone--{group}" aria-labelledby="section-{group}">
      <SectionHead {group} count={groupSessions.length} />
      <ul class="entries" class:is-empty={groupSessions.length === 0} role="list">
        {#each groupSessions as session (session.sessionId)}
          <li
            animate:flip={{ duration: moveMs() }}
            in:receiveSession={{ key: session.sessionId, duration: moveMs() }}
            out:sendSession={{ key: session.sessionId, duration: moveMs() }}
          >
            <SessionEntry {session} {onopen} />
          </li>
        {/each}
      </ul>
      {#if groupSessions.length === 0}
        <p class="section-empty">{EMPTY_SECTION_TEXT[group]}</p>
      {/if}
    </section>
  {/each}
</div>
