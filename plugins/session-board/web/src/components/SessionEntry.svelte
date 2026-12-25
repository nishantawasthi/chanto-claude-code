<script lang="ts">
  import type { BoardSession } from '../../../shared/board-session.ts'
  import { board } from '../state/board.svelte.ts'
  import { detail } from '../state/detail.svelte.ts'
  import { ALERT_ICONS, alertKindOf, nameOf, needsYou } from '../facts/session-facts.ts'
  import Icon from './Icon.svelte'
  import OpenTime from './OpenTime.svelte'
  import StepLine from './StepLine.svelte'
  import StepNow from './StepNow.svelte'

  let { session, onopen }: { session: BoardSession; onopen: (sessionId: string) => void } = $props()

  const alertKind = $derived(needsYou(session) ? alertKindOf(session) : undefined)
</script>

<button
  class="entry"
  class:is-changed={board.changes[session.sessionId] !== undefined}
  class:is-selected={detail.sessionId === session.sessionId}
  data-session={session.sessionId}
  onclick={() => onopen(session.sessionId)}>
  <span class="entry-name">
    <span class="session-name">
      {#if alertKind}
        <Icon symbol={ALERT_ICONS[alertKind]} className="icon--{alertKind}" />
      {/if}
      <span class="session-label" title={nameOf(session)}>{nameOf(session)}</span>
    </span>
    <OpenTime {session} />
  </span>
  <span class="task" class:task--none={!session.task}>{session.task || 'No task'}</span>
  <span class="entry-steps">{#if session.steps.length > 0}<StepLine {session} />{/if}</span>
  <span class="entry-now">{#if !alertKind}<StepNow {session} />{/if}</span>
</button>
