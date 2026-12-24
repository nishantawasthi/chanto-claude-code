import { expect, test } from 'claude-code/testing'

import { findHandoff } from './handoff-block'

const FENCE = '```'

const ANSWERS = [
  {
    rule: 'a block with a folder hands over both',
    answer: `Docs updated.\n\n${FENCE}handoff /work/my orders\nContinue lane B.\nNext step: build.\n${FENCE}\n`,
    handoff: { prompt: 'Continue lane B.\nNext step: build.', folder: '/work/my orders' },
  },
  {
    rule: 'a block with no folder hands over the prompt alone',
    answer: `${FENCE}handoff\nContinue lane B.\n${FENCE}`,
    handoff: { prompt: 'Continue lane B.' },
  },
  {
    rule: 'the last of several blocks wins',
    answer: `${FENCE}handoff\nOld prompt.\n${FENCE}\n\n${FENCE}handoff\nNew prompt.\n${FENCE}`,
    handoff: { prompt: 'New prompt.' },
  },
  {
    rule: 'Windows line ends are read the same',
    answer: `${FENCE}handoff C:\\work\\orders\r\nContinue lane B.\r\nNext step: build.\r\n${FENCE}\r\n`,
    handoff: { prompt: 'Continue lane B.\nNext step: build.', folder: 'C:\\work\\orders' },
  },
  { rule: 'another kind of block is no handoff', answer: `${FENCE}text\nContinue lane B.\n${FENCE}`, handoff: undefined },
  { rule: 'a longer word is no handoff', answer: `${FENCE}handoffs\nContinue lane B.\n${FENCE}`, handoff: undefined },
]

for (const { rule, answer, handoff } of ANSWERS) {
  test(rule, () => {
    expect(findHandoff(answer)).toEqual(handoff)
  })
}
