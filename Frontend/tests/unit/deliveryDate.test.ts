import { deepStrictEqual, strictEqual } from 'node:assert'
import { test } from 'node:test'
import { formatShortDate, isDateOnly } from '../../src/shared/lib/date'
import {
  canFinishTrip,
  hasDeliveryDate,
  missingFieldValue,
  missingTripFieldsOf,
  tripWarningsOf,
} from '../../src/features/fletes/domain/tripAlerts'
import { missingFuelDataWarning, missingFuelPaymentMethodLabel } from '../../src/features/fletes/domain/fuelLoad'
import { sampleFuelLoad, sampleTrip } from './fixtures'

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
    deepStrictEqual(missingTripFieldsOf({ deliveryDate, freightValue: 1000000 }), [
      {
        key: 'deliveryDate',
        label: 'Fecha de entrega',
        value: missingFieldValue,
      },
    ])
    strictEqual(hasDeliveryDate({ deliveryDate }), false)
    strictEqual(canFinishTrip({ deliveryDate, freightValue: 1000000 }), false)
  }
  strictEqual(missingFieldValue, 'Falta especificar')
})

test('missingTripFieldsOf no marca nada cuando deliveryDate es una fecha real', () => {
  const trip = sampleTrip({ deliveryDate: '2026-12-16', freightValue: 1000000 })
  deepStrictEqual(missingTripFieldsOf(trip), [])
  strictEqual(hasDeliveryDate(trip), true)
  strictEqual(canFinishTrip(trip), true)
})

test('missingTripFieldsOf marca método, fecha y guía faltantes en cargas históricas', () => {
  const trip = sampleTrip({
    deliveryDate: '2026-12-16',
    freightValue: 1000000,
    fuelLoads: [
      sampleFuelLoad({ id: 'carga-historica', amount: 587103, paymentMethod: null }),
      sampleFuelLoad({
        id: 'carga-al-dia',
        amount: 10000,
        paymentMethod: 'shell',
        fuelDate: '2024-05-10',
        fuelGuide: 'G-100',
      }),
    ],
  })
  deepStrictEqual(missingTripFieldsOf(trip), [
    {
      key: 'fuelMethod:carga-historica',
      label: 'Método de pago',
      value: missingFuelPaymentMethodLabel,
    },
    {
      key: 'fuelDate:carga-historica',
      label: 'Fecha de carga',
      value: 'Falta completar',
    },
    {
      key: 'fuelGuide:carga-historica',
      label: 'Número de guía',
      value: 'Falta completar',
    },
  ])
  strictEqual(missingFuelPaymentMethodLabel, 'Falta especificar')
  strictEqual(canFinishTrip(trip), false)
})

test('missingTripFieldsOf no marca cargas vacías ni cargas completas con método, fecha y guía válidos', () => {
  const trip = sampleTrip({
    deliveryDate: '2026-12-16',
    freightValue: 1000000,
    fuelLoads: [
      sampleFuelLoad({ id: 'vacia' }),
      sampleFuelLoad({
        id: 'completa',
        odometer: 10,
        liters: 5,
        amount: 100,
        paymentMethod: 'copec',
        fuelDate: '2024-05-10',
        fuelGuide: 'G-100',
      }),
    ],
  })
  deepStrictEqual(missingTripFieldsOf(trip), [])
  strictEqual(canFinishTrip(trip), true)
})

test('missingTripFieldsOf rechaza fecha futura o irreal, guía inválida y guía duplicada por flete', () => {
  const trip = sampleTrip({
    deliveryDate: '2026-12-16',
    freightValue: 1000000,
    fuelLoads: [
      sampleFuelLoad({
        id: 'futura',
        amount: 1000,
        paymentMethod: 'cash',
        fuelDate: '2999-01-01',
        fuelGuide: 'G-1',
      }),
      sampleFuelLoad({
        id: 'duplicada-a',
        amount: 1000,
        paymentMethod: 'shell',
        fuelDate: '2024-05-10',
        fuelGuide: 'g-dup',
      }),
      sampleFuelLoad({
        id: 'duplicada-b',
        amount: 1000,
        paymentMethod: 'copec',
        fuelDate: '2024-05-10',
        fuelGuide: 'G-DUP ',
      }),
      sampleFuelLoad({
        id: 'guia-larga',
        amount: 1000,
        paymentMethod: 'cash',
        fuelDate: '2024-05-10',
        fuelGuide: 'x'.repeat(41),
      }),
    ],
  })
  deepStrictEqual(
    missingTripFieldsOf(trip).map((field) => [field.key, field.value]),
    [
      ['fuelDate:futura', 'Fecha inválida'],
      ['fuelGuideDuplicate:duplicada-a', 'Guía duplicada'],
      ['fuelGuideDuplicate:duplicada-b', 'Guía duplicada'],
      ['fuelGuide:guia-larga', 'Máximo 40 caracteres'],
    ],
  )
  strictEqual(canFinishTrip(trip), false)
})

test('tripWarningsOf avisa Datos faltantes en una carga migrada con datos numéricos vacíos', () => {
  const trip = sampleTrip({
    fuelLoads: [
      sampleFuelLoad({ id: 'legacy-expense-1', amount: 587103, paymentMethod: null }),
      sampleFuelLoad({ id: 'completa', odometer: 10, liters: 5, amount: 100, paymentMethod: 'cash' }),
    ],
  })
  deepStrictEqual(tripWarningsOf(trip), [
    {
      key: 'fuelWarning:legacy-expense-1',
      label: 'Combustible',
      value: missingFuelDataWarning,
    },
  ])
  strictEqual(missingFuelDataWarning, 'Datos faltantes')
})

test('la fecha de entrega se muestra en es-CL con el helper de fechas existente', () => {
  strictEqual(formatShortDate('2026-12-16'), '16-12-2026')
})
