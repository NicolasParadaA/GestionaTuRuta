import test from 'node:test'
import assert from 'node:assert/strict'
import {
  stepIdAfterKey,
  stepIndicatorLabelOf,
  stepPositionOf,
} from '../../src/shared/lib/steps'

const ids = ['data', 'fuel', 'expenses', 'advances'] as const

test('stepPositionOf reports the active position, neighbours and boundaries', () => {
  assert.deepEqual(stepPositionOf(ids, 'data'), {
    index: 0,
    position: 1,
    total: 4,
    previousId: null,
    nextId: 'fuel',
  })
  assert.deepEqual(stepPositionOf(ids, 'fuel'), {
    index: 1,
    position: 2,
    total: 4,
    previousId: 'data',
    nextId: 'expenses',
  })
  assert.deepEqual(stepPositionOf(ids, 'advances'), {
    index: 3,
    position: 4,
    total: 4,
    previousId: 'expenses',
    nextId: null,
  })
})

test('stepPositionOf ignores a step that is not in the list', () => {
  assert.deepEqual(stepPositionOf(ids, 'missing' as string), {
    index: -1,
    position: 0,
    total: 4,
    previousId: null,
    nextId: null,
  })
  assert.deepEqual(stepPositionOf([], 'data'), {
    index: -1,
    position: 0,
    total: 0,
    previousId: null,
    nextId: null,
  })
})

test('stepIndicatorLabelOf writes «Paso N de total» for each step', () => {
  assert.equal(stepIndicatorLabelOf(ids, 'data'), 'Paso 1 de 4')
  assert.equal(stepIndicatorLabelOf(ids, 'fuel'), 'Paso 2 de 4')
  assert.equal(stepIndicatorLabelOf(ids, 'expenses'), 'Paso 3 de 4')
  assert.equal(stepIndicatorLabelOf(ids, 'advances'), 'Paso 4 de 4')
  assert.equal(stepIndicatorLabelOf(ids, 'missing' as string), '')
})

test('stepIdAfterKey moves with arrow keys wrapping and jumps with Home/End', () => {
  assert.equal(stepIdAfterKey(ids, 'data', 'ArrowRight'), 'fuel')
  assert.equal(stepIdAfterKey(ids, 'fuel', 'ArrowLeft'), 'data')
  assert.equal(stepIdAfterKey(ids, 'advances', 'ArrowRight'), 'data')
  assert.equal(stepIdAfterKey(ids, 'data', 'ArrowLeft'), 'advances')
  assert.equal(stepIdAfterKey(ids, 'expenses', 'Home'), 'data')
  assert.equal(stepIdAfterKey(ids, 'fuel', 'End'), 'advances')
})

test('stepIdAfterKey ignores unsupported keys, unknown steps and empty lists', () => {
  assert.equal(stepIdAfterKey(ids, 'data', 'ArrowDown'), null)
  assert.equal(stepIdAfterKey(ids, 'missing' as string, 'ArrowRight'), null)
  assert.equal(stepIdAfterKey([], 'data', 'ArrowRight'), null)
})
