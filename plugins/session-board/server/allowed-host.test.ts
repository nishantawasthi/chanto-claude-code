import assert from 'node:assert/strict'
import { test } from 'node:test'

import { isAllowedHost } from './allowed-host.ts'

const PORT = 4790

test('the loopback address and localhost on the board port are allowed', () => {
  assert.equal(isAllowedHost('127.0.0.1:4790', PORT), true)
  assert.equal(isAllowedHost('localhost:4790', PORT), true)
})

test('another name, another port or no Host header is rejected', () => {
  assert.equal(isAllowedHost('rebind.example.com:4790', PORT), false)
  assert.equal(isAllowedHost('127.0.0.1:4791', PORT), false)
  assert.equal(isAllowedHost('127.0.0.1', PORT), false)
  assert.equal(isAllowedHost(undefined, PORT), false)
})
