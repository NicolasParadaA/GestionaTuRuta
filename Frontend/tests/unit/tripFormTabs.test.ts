import test from 'node:test'
import assert from 'node:assert/strict'
import {
  firstFinishTripBlockerFieldOf,
  firstInvalidTripFieldOf,
  tripFormTabLabels,
  tripFormTabs,
} from '../../src/features/fletes/domain/tripFormTabs'

test('the trip editor exposes the four exact tab labels in order', () => {
  assert.deepEqual(
    tripFormTabs.map((tab) => tab.label),
    ['Datos del flete', 'Combustible y odómetro', 'Gastos del flete', 'Abonos del flete'],
  )
  assert.equal(tripFormTabLabels.data, 'Datos del flete')
})

test('the first invalid save field decides the responsible tab and focus target', () => {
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
    { tab: 'data', elementId: 'freightValue' },
  )
  assert.deepEqual(
    firstInvalidTripFieldOf({
      freightInvalid: false,
      weightInvalid: true,
      fuelLitersInvalidIds: ['carga-1'],
    }),
    { tab: 'data', elementId: 'weight' },
  )
  assert.deepEqual(
    firstInvalidTripFieldOf({
      freightInvalid: false,
      weightInvalid: false,
      fuelLitersInvalidIds: ['carga-2', 'carga-1'],
    }),
    { tab: 'fuel', elementId: 'carga-2-liters' },
  )
})

test('a blocked finish points to the first missing field tab', () => {
  assert.deepEqual(
    firstFinishTripBlockerFieldOf({
      deliveryDateBlocked: true,
      freightValueBlocked: true,
      paymentMethodLoadIds: ['carga-1'],
    }),
    { tab: 'data', elementId: 'deliveryDate' },
  )
  assert.deepEqual(
    firstFinishTripBlockerFieldOf({
      deliveryDateBlocked: false,
      freightValueBlocked: true,
      paymentMethodLoadIds: ['carga-1'],
    }),
    { tab: 'data', elementId: 'freightValue' },
  )
  assert.deepEqual(
    firstFinishTripBlockerFieldOf({
      deliveryDateBlocked: false,
      freightValueBlocked: false,
      paymentMethodLoadIds: ['carga-1'],
    }),
    { tab: 'fuel', elementId: 'carga-1-payment-method' },
  )
})
