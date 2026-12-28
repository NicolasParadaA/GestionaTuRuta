import test from 'node:test'
import assert from 'node:assert/strict'
import { tabIdAfterKey } from '../../src/shared/lib/tabs'

const ids = ['data', 'fuel', 'expenses', 'advances'] as const

test('ArrowRight and ArrowLeft move through tabs with wrap-around', () => {
  assert.equal(tabIdAfterKey(ids, 'data', 'ArrowRight'), 'fuel')
  assert.equal(tabIdAfterKey(ids, 'fuel', 'ArrowLeft'), 'data')
  assert.equal(tabIdAfterKey(ids, 'advances', 'ArrowRight'), 'data')
  assert.equal(tabIdAfterKey(ids, 'data', 'ArrowLeft'), 'advances')
})

test('Home and End jump to the first and last tabs', () => {
  assert.equal(tabIdAfterKey(ids, 'expenses', 'Home'), 'data')
  assert.equal(tabIdAfterKey(ids, 'fuel', 'End'), 'advances')
})

test('unsupported keys or unknown tabs do not navigate', () => {
  assert.equal(tabIdAfterKey(ids, 'data', 'ArrowDown'), null)
  assert.equal(tabIdAfterKey(ids, 'missing' as string, 'ArrowRight'), null)
  assert.equal(tabIdAfterKey([], 'data', 'ArrowRight'), null)
})
