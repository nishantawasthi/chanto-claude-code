import assert from 'node:assert/strict'
import { test } from 'node:test'

import { errorMessageOf, hasErrorCode } from '../shared/error-details.ts'

test('an Error gives its message and any other thrown value gives its text', () => {
  assert.equal(errorMessageOf(new Error('port taken')), 'port taken')
  assert.equal(errorMessageOf('port taken'), 'port taken')
  assert.equal(errorMessageOf(undefined), 'undefined')
})

test('only an Error with the same code has that code', () => {
  const noSuchProcess = Object.assign(new Error('kill ESRCH'), { code: 'ESRCH' })

  assert.equal(hasErrorCode(noSuchProcess, 'ESRCH'), true)
  assert.equal(hasErrorCode(noSuchProcess, 'EPERM'), false)
  assert.equal(hasErrorCode(new Error('no code'), 'ESRCH'), false)
  assert.equal(hasErrorCode({ code: 'ESRCH' }, 'ESRCH'), false)
  assert.equal(hasErrorCode(undefined, 'ESRCH'), false)
})
