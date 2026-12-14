import assert from 'node:assert/strict'
import { test } from 'node:test'

import { boardPortFrom } from '../shared/board-port.mjs'

test('BOARD_PORT unset or empty gives the default port', () => {
  assert.equal(boardPortFrom({}), 4790)
  assert.equal(boardPortFrom({ BOARD_PORT: '' }), 4790)
})

test('a whole number from 1 to 65535 is the port', () => {
  assert.equal(boardPortFrom({ BOARD_PORT: '1' }), 1)
  assert.equal(boardPortFrom({ BOARD_PORT: '65535' }), 65535)
})

test('port 0, a port past 65535 and anything that is not a whole number are refused', () => {
  for (const portText of ['0', '65536', '-1', '47.5', 'abc']) {
    assert.throws(() => boardPortFrom({ BOARD_PORT: portText }), /BOARD_PORT must be a whole number from 1 to 65535/, portText)
  }
})
