<script lang="ts">
  import type { BoardSession, StepState } from '../../../shared/board-session.ts'
  import { board } from '../state/board.svelte.ts'
  import { countDone } from '../facts/session-facts.ts'
  import Icon from './Icon.svelte'

  let { session }: { session: BoardSession } = $props()

  const STATES_DRAWN_AS_ICONS: StepState[] = ['review', 'fixing', 'blocked']
  // Past this many steps the waiting marks would touch, so the track alone stands for them.
  const MOST_STEPS_WITH_WAITING_MARKS = 10

  const isCrowded = $derived(session.steps.length > MOST_STEPS_WITH_WAITING_MARKS)
  const lastIndex = $derived(Math.max(session.steps.length - 1, 1))
  const percentAlong = (stepIndex: number) => Math.min(stepIndex / lastIndex, 1) * 100
  const doneCount = $derived(countDone(session))
  const change = $derived(board.changes[session.sessionId])
  const toPercent = $derived(percentAlong(doneCount))
  const fromPercent = $derived(change ? percentAlong(change.doneBefore) : toPercent)
</script>

<span class="steps" class:is-changed={change !== undefined} class:is-crowded={isCrowded}>
  <span class="line" role="img" aria-label="{doneCount} of {session.steps.length} steps done">
    <span class="line-track"></span>
    <span class="line-fill" class:is-filling={fromPercent !== toPercent} style:--from="{fromPercent}%" style:--to="{toPercent}%"></span>
    {#each session.steps as step, index}
      {#if STATES_DRAWN_AS_ICONS.includes(step.state)}
        <Icon symbol="s-{step.state}" className="line-icon state--{step.state}" style="--x: {percentAlong(index)}%" />
      {:else if step.state !== 'waiting' || !isCrowded}
        <span class="mark mark--{step.state}" class:is-just-finished={change?.finishedStepIndexes.includes(index)} style:--x="{percentAlong(index)}%"></span>
      {/if}
    {/each}
  </span>
  <span class="step-count">{doneCount}/{session.steps.length}</span>
</span>
