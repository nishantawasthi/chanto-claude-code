import type { EngineInterface } from 'claude-code'

type SurfaceElements = ReturnType<EngineInterface['ui']['resolve']>

type HandoffBand = {
  promptFirstLine: string
  hasRoomForPanel: boolean
  continueHere: () => Promise<void>
  continueInNewTab?: () => Promise<void>
  hideBand: () => Promise<void>
}

type PanelButton = {
  key: string
  name: string
  effect: string
  colors: { fill: string; name: string; effect: string }
  onPress: () => Promise<void>
}

export const PANEL_ROWS = 7
export const PANEL_COLUMNS = 66
const BUTTON_SIDE_COLUMNS = 3

const PLUM = {
  panel: '#2B2740',
  title: '#F4F2FB',
  quiet: '#BDB6D6',
  arrow: '#C8B8F8',
  mainButton: { fill: '#C8B8F8', name: '#211B36', effect: '#443A66' },
  otherButton: { fill: '#453E63', name: '#F4F2FB', effect: '#CFC8E6' },
}

function roundedTop(columns: number): string {
  return `▗${'▄'.repeat(columns - 2)}▖`
}

function roundedBottom(columns: number): string {
  return `▝${'▀'.repeat(columns - 2)}▘`
}

function drawPanelButton({ Box, Button, Text }: SurfaceElements, { key, name, effect, colors, onPress }: PanelButton) {
  const columns = Math.max(name.length, effect.length) + 2 * BUTTON_SIDE_COLUMNS

  return (
    <Button key={key} label={name} onPress={onPress}>
      <Box flexDirection="column" width={columns}>
        <Text color={colors.fill}>{roundedTop(columns)}</Text>
        <Box flexDirection="column" backgroundColor={colors.fill} paddingX={BUTTON_SIDE_COLUMNS}>
          <Text bold color={colors.name}>{name}</Text>
          <Text color={colors.effect}>{effect}</Text>
        </Box>
        <Text color={colors.fill}>{roundedBottom(columns)}</Text>
      </Box>
    </Button>
  )
}

function drawPanel(elements: SurfaceElements, { promptFirstLine, continueHere, continueInNewTab, hideBand }: HandoffBand) {
  const { Box, Button, Text } = elements

  return (
    <Box flexDirection="column" width={PANEL_COLUMNS}>
      <Text color={PLUM.panel}>{roundedTop(PANEL_COLUMNS)}</Text>
      <Box flexDirection="column" backgroundColor={PLUM.panel} paddingX={2}>
        <Box paddingX={1}>
          <Text color={PLUM.quiet} wrap="truncate-end">
            <Text color={PLUM.arrow}>↪ </Text>
            <Text bold color={PLUM.title}>Handoff ready  </Text>
            {promptFirstLine}
          </Text>
        </Box>
        <Box gap={1}>
          {drawPanelButton(elements, {
            key: 'continue-here',
            name: 'Continue here',
            effect: 'clears this chat',
            colors: PLUM.mainButton,
            onPress: continueHere,
          })}
          {continueInNewTab !== undefined &&
            drawPanelButton(elements, {
              key: 'continue-in-new-tab',
              name: 'Continue in new tab',
              effect: 'closes this one',
              colors: PLUM.otherButton,
              onPress: continueInNewTab,
            })}
          <Button key="not-now" label="Not now" role="dismiss" onPress={hideBand}>
            <Box paddingX={1} paddingTop={1}>
              <Text color={PLUM.quiet}>Not now</Text>
            </Box>
          </Button>
        </Box>
      </Box>
      <Text color={PLUM.panel}>{roundedBottom(PANEL_COLUMNS)}</Text>
    </Box>
  )
}

function drawOneRow({ Box, Button, Text }: SurfaceElements, { continueHere, continueInNewTab, hideBand }: HandoffBand) {
  return (
    <Box gap="sm">
      <Text bold>↪ Handoff ready</Text>
      <Button key="continue-here" variant="primary" label="Continue here" onPress={continueHere} />
      {continueInNewTab !== undefined && (
        <Button key="continue-in-new-tab" label="Continue in new tab" onPress={continueInNewTab} />
      )}
      <Button key="not-now" plain dimColor role="dismiss" label="Not now" onPress={hideBand} />
    </Box>
  )
}

export function drawHandoffBand(elements: SurfaceElements, band: HandoffBand) {
  return band.hasRoomForPanel ? drawPanel(elements, band) : drawOneRow(elements, band)
}
