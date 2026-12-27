import { deepStrictEqual, strictEqual } from 'node:assert'
import { test } from 'node:test'
import { formatShortDate, isDateOnly } from '../../src/shared/lib/date'
import {
  canFinishTrip,
  hasDeliveryDate,
  missingFieldValue,
  missingTripFieldsOf,
} from '../../src/features/fletes/domain/tripAlerts'
import { sampleTrip } from './fixtures'

test('isDateOnly acepta solo fechas reales YYYY-MM-DD sin corrimiento de zona', () => {
  strictEqual(isDateOnly('2026-12-16'), true)
  strictEqual(isDateOnly('2024-02-29'), true)
  strictEqual(isDateOnly('2026-02-29'), false)
  strictEqual(isDateOnly('2026-02-31'), false)
  strictEqual(isDateOnly('2026-13-01'), false)
  strictEqual(isDateOnly('2026-3-14'), false)
  strictEqual(isDateOnly('16-12-2026'), false)
  strictEqual(isDateOnly('2026-12-16T00:00:00.000Z'), false)
  strictEqual(isDateOnly(''), false)
})

test('missingTripFieldsOf marca deliveryDate null, vacío o inválido como Falta especificar', () => {
  for (const deliveryDate of [null, '', '2026-02-31', '16-12-2026']) {
    deepStrictEqual(missingTripFieldsOf({ deliveryDate }), [
      {
        key: 'deliveryDate',
        label: 'Fecha de entrega',
        value: missingFieldValue,
      },
    ])
    strictEqual(hasDeliveryDate({ deliveryDate }), false)
    strictEqual(canFinishTrip({ deliveryDate }), false)
  }
  strictEqual(missingFieldValue, 'Falta especificar')
})

test('missingTripFieldsOf no marca nada cuando deliveryDate es una fecha real', () => {
  const trip = sampleTrip({ deliveryDate: '2026-12-16' })
  deepStrictEqual(missingTripFieldsOf(trip), [])
  strictEqual(hasDeliveryDate(trip), true)
  strictEqual(canFinishTrip(trip), true)
})

test('la fecha de entrega se muestra en es-CL con el helper de fechas existente', () => {
  strictEqual(formatShortDate('2026-12-16'), '16-12-2026')
})
