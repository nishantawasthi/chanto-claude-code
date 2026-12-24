import assert from 'node:assert/strict'
import { test } from 'node:test'

import { agentColours, agentColoursById } from './agent-colours.ts'

test('a type in the table keeps its own colour', () => {
  assert.deepEqual(agentColours(['ui-designer', 'researcher']), ['var(--agent-ui-designer)', 'var(--agent-researcher)'])
})

test('a type outside the table picks a colour by the sum of its character codes', () => {
  const claudeCodeGuideSum = [...'claude-code-guide'].reduce((sum, character) => sum + (character.codePointAt(0) ?? 0), 0)
  const expectedType = ['coder', 'ui-designer', 'ui-reviewer', 'code-reviewer', 'researcher'][claudeCodeGuideSum % 5]

  assert.deepEqual(agentColours(['claude-code-guide']), [`var(--agent-${expectedType})`])
})

test('the second agent of a type is shaded toward the text colour and the third is plain again', () => {
  const shaded = 'color-mix(in srgb, var(--agent-coder), var(--text) 55%)'

  assert.deepEqual(agentColours(['coder', 'ui-designer', 'coder', 'coder']), ['var(--agent-coder)', 'var(--agent-ui-designer)', shaded, 'var(--agent-coder)'])
})

test('an agent keeps its colour when it moves from running to finished', () => {
  const agentStartedAt = (id: string, startedAtMs: number) => ({ id, agentType: 'coder', description: '', startedAtMs })
  const first = agentStartedAt('first', 1_000)
  const second = agentStartedAt('second', 2_000)

  assert.deepEqual(agentColoursById([first, second]).get('first'), agentColoursById([second, first]).get('first'))
})
