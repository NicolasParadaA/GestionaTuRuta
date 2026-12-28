import test from 'node:test'
import assert from 'node:assert/strict'
import {
  firstFinishTripBlockerFieldOf,
  firstInvalidTripFieldOf,
  tripFormStepLabels,
  tripFormSteps,
} from '../../src/features/fletes/domain/tripFormSteps'

test('the trip editor exposes the four exact step labels in order', () => {
  assert.deepEqual(
    tripFormSteps.map((step) => step.label),
    ['Datos del flete', 'Combustible y odómetro', 'Gastos del flete', 'Abonos del flete'],
  )
  assert.deepEqual(
    tripFormSteps.map((step) => step.id),
    ['data', 'fuel', 'expenses', 'advances'],
  )
  assert.equal(tripFormStepLabels.data, 'Datos del flete')
})

test('the first invalid save field decides the responsible step and focus target', () => {
  assert.equal(
    firstInvalidTripFieldOf({
      freightInvalid: false,
      weightInvalid: false,
      fuelLitersInvalidIds: [],
    }),
    null,
  )
  assert.deepEqual(
    firstInvalidTripFieldOf({
      freightInvalid: true,
      weightInvalid: true,
      fuelLitersInvalidIds: ['carga-1'],
    }),
    { step: 'data', elementId: 'freightValue' },
  )
  assert.deepEqual(
    firstInvalidTripFieldOf({
      freightInvalid: false,
      weightInvalid: true,
      fuelLitersInvalidIds: ['carga-1'],
    }),
    { step: 'data', elementId: 'weight' },
  )
  assert.deepEqual(
    firstInvalidTripFieldOf({
      freightInvalid: false,
      weightInvalid: false,
      fuelLitersInvalidIds: ['carga-2', 'carga-1'],
    }),
    { step: 'fuel', elementId: 'carga-2-liters' },
  )
})

test('a blocked finish points to the first missing field step', () => {
  assert.deepEqual(
    firstFinishTripBlockerFieldOf({
      deliveryDateBlocked: true,
      freightValueBlocked: true,
      paymentMethodLoadIds: ['carga-1'],
    }),
    { step: 'data', elementId: 'deliveryDate' },
  )
  assert.deepEqual(
    firstFinishTripBlockerFieldOf({
      deliveryDateBlocked: false,
      freightValueBlocked: true,
      paymentMethodLoadIds: ['carga-1'],
    }),
    { step: 'data', elementId: 'freightValue' },
  )
  assert.deepEqual(
    firstFinishTripBlockerFieldOf({
      deliveryDateBlocked: false,
      freightValueBlocked: false,
      paymentMethodLoadIds: ['carga-1'],
    }),
    { step: 'fuel', elementId: 'carga-1-payment-method' },
  )
  assert.equal(
    firstFinishTripBlockerFieldOf({
      deliveryDateBlocked: false,
      freightValueBlocked: false,
      paymentMethodLoadIds: [],
    }),
    null,
  )
})
