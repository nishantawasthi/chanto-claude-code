import type { RunningAgent } from '../../../shared/board-session.ts'

// The band in the session-progress mod keeps a copy of this table, so change both together.
const AGENT_TYPES_WITH_OWN_COLOUR = ['coder', 'ui-designer', 'ui-reviewer', 'code-reviewer', 'researcher']
const SHADE_TOWARD_TEXT_PERCENT = 55

function colourTypeOf(agentType: string): string {
  if (AGENT_TYPES_WITH_OWN_COLOUR.includes(agentType)) return agentType

  const charCodeSum = [...agentType].reduce((sum, character) => sum + (character.codePointAt(0) ?? 0), 0)
  return AGENT_TYPES_WITH_OWN_COLOUR[charCodeSum % AGENT_TYPES_WITH_OWN_COLOUR.length] // Reordering the table changes every other type's colour.
}

/** Start order keeps an agent's colour when it moves from running to finished. */
export function agentColoursById(agents: RunningAgent[]): Map<string, string> {
  const agentsByStart = agents.toSorted((a, b) => a.startedAtMs - b.startedAtMs)
  const colours = agentColours(agentsByStart.map(({ agentType }) => agentType))

  return new Map(agentsByStart.map(({ id }, index) => [id, colours[index]]))
}

/** A CSS colour for each agent, in order. The second agent of a type in one session is shaded, the third is plain again, and so on. */
export function agentColours(agentTypes: string[]): string[] {
  const seenCountByType = new Map<string, number>()

  return agentTypes.map(agentType => {
    const sameTypeIndex = seenCountByType.get(agentType) ?? 0
    seenCountByType.set(agentType, sameTypeIndex + 1)

    const colour = `var(--agent-${colourTypeOf(agentType)})`
    const isShaded = sameTypeIndex % 2 === 1
    return isShaded ? `color-mix(in srgb, ${colour}, var(--text) ${SHADE_TOWARD_TEXT_PERCENT}%)` : colour
  })
}
