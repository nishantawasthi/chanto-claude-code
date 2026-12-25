import type { EngineInterface } from 'claude-code'

import type { Explanation } from '../types'

type SurfaceElements = ReturnType<EngineInterface['ui']['resolve']>

const BUTTON_COLORS = { fill: '#453E63', name: '#F4F2FB' }

const EXPLANATIONS: Explanation[] = [
  { key: 'simpler', name: 'Simpler', request: 'Simpler: say your last reply again in easier words.' },
  { key: 'more-detail', name: 'More detail', request: 'More detail: explain your last reply more fully.' },
]

export function drawExplainButtons(
  { Box, Button, Text }: SurfaceElements,
  askFor: (explanation: Explanation) => Promise<void>,
) {
  return (
    <Box gap={1}>
      {EXPLANATIONS.map(explanation => (
        <Button key={explanation.key} label={explanation.name} onPress={() => askFor(explanation)}>
          <Box backgroundColor={BUTTON_COLORS.fill} paddingX={2}>
            <Text bold color={BUTTON_COLORS.name}>{explanation.name}</Text>
          </Box>
        </Button>
      ))}
    </Box>
  )
}
