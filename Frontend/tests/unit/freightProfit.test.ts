import { deepStrictEqual, strictEqual } from 'node:assert'
import { test } from 'node:test'
import { normalizeExpenseCategory } from '../../src/features/fletes/domain/expense'
import * as freightProfitModule from '../../src/features/fletes/domain/freightProfit'
import {
  freightProfitLabels,
  freightProfitOf,
  freightValuePrompt,
  hasFreightValue,
  monthlyProfitChartOf,
  readFreightValueInput,
  tripRealExpensesOf,
  tripUtilityOf,
} from '../../src/features/fletes/domain/freightProfit'
import { canFinishTrip, missingTripFieldsOf } from '../../src/features/fletes/domain/tripAlerts'
import {
  sampleAdvance,
  sampleExpense,
  sampleFuelLoad,
  sampleTrip,
} from './fixtures'

const december = new Date(2026, 11, 15, 12, 0, 0)

test('los rótulos y el prompt de S9 son los textos exactos aprobados', () => {
  deepStrictEqual(freightProfitLabels, {
    freightValue: 'Valor del flete',
    ramplaRent: 'Arriendo de rampla (13%)',
    commission: 'Comisión (10%)',
    result: 'Resultado',
    utility: 'Utilidad',
  })
  strictEqual(freightValuePrompt, 'Ingrese valor del flete')
})

test('freightProfitOf aplica el 13% de rampla y luego el 10% de comisión con redondeo CLP', () => {
  deepStrictEqual(freightProfitOf(1000000), {
    freightValue: 1000000,
    ramplaRent: 130000,
    commission: 87000,
    result: 783000,
  })
  deepStrictEqual(freightProfitOf(999), {
    freightValue: 999,
    ramplaRent: 130,
    commission: 87,
    result: 782,
  })
})

test('un valor del flete ausente, cero o negativo no participa del desglose', () => {
  strictEqual(hasFreightValue(null), false)
  strictEqual(hasFreightValue(undefined), false)
  strictEqual(hasFreightValue(0), false)
  strictEqual(hasFreightValue(-1), false)
  strictEqual(hasFreightValue(Number.NaN), false)
  strictEqual(hasFreightValue(1), true)
  strictEqual(freightProfitOf(null), null)
  strictEqual(freightProfitOf(0), null)
  strictEqual(freightProfitOf(-100), null)
})

test('tripUtilityOf resta cargas y gastos no combustibles del flete, pero no resta abonos', () => {
  const trip = sampleTrip({
    id: 'flete-utilidad',
    freightValue: 1000000,
    fuelLoads: [sampleFuelLoad({ id: 'carga-1', amount: 80000, paymentMethod: 'cash' })],
    advances: [sampleAdvance({ id: 'abono-1', amount: 100000 })],
  })
  const expenses = [
    sampleExpense({ id: 'peaje', tripId: 'flete-utilidad', amount: 15000, category: 'toll' }),
    sampleExpense({ id: 'repuesto', tripId: 'flete-utilidad', amount: 3000, category: 'parts' }),
    sampleExpense({ id: 'comida', tripId: 'flete-utilidad', amount: 2000, category: 'food' }),
    sampleExpense({ id: 'otro', tripId: 'flete-utilidad', amount: 5000, category: 'other' }),
    sampleExpense({
      id: 'legado-combustible',
      tripId: 'flete-utilidad',
      amount: 99999,
      category: normalizeExpenseCategory('fuel'),
    }),
    sampleExpense({ id: 'ajeno', tripId: 'otro-flete', amount: 77777, category: 'other' }),
  ]

  strictEqual(tripRealExpensesOf(trip, expenses), 105000)
  strictEqual(tripUtilityOf(trip, expenses), 678000)

  const example = sampleTrip({
    id: 'flete-ejemplo',
    freightValue: 1000000,
    fuelLoads: [sampleFuelLoad({ id: 'carga-1', amount: 80000 })],
    advances: [sampleAdvance({ id: 'abono-1', amount: 100000 })],
  })
  strictEqual(tripUtilityOf(example, []), 703000)
  strictEqual(tripUtilityOf(sampleTrip({ id: 'sin-valor', freightValue: null }), []), null)
})

test('la alerta de valor del flete usa Falta especificar y bloquea terminar sin valor positivo', () => {
  for (const freightValue of [null, 0, -5]) {
    const missing = missingTripFieldsOf({
      deliveryDate: '2026-12-16',
      freightValue,
    })
    deepStrictEqual(missing, [
      { key: 'freightValue', label: 'Valor del flete', value: 'Falta especificar' },
    ])
    strictEqual(canFinishTrip({ deliveryDate: '2026-12-16', freightValue }), false)
  }

  const complete = sampleTrip({
    deliveryDate: '2026-12-16',
    freightValue: 1000000,
  })
  deepStrictEqual(missingTripFieldsOf(complete), [])
  strictEqual(canFinishTrip(complete), true)
})

test('readFreightValueInput clasifica vacío, válido, inválido y negativo en es-CL', () => {
  deepStrictEqual(readFreightValueInput(''), { status: 'empty' })
  deepStrictEqual(readFreightValueInput('1.000.000'), { status: 'valid', value: 1000000 })
  deepStrictEqual(readFreightValueInput('0'), { status: 'valid', value: 0 })
  deepStrictEqual(readFreightValueInput('-100'), { status: 'negative' })
  deepStrictEqual(readFreightValueInput('abc'), { status: 'invalid' })
})

test('formatFreightValueInput agrupa miles CLP al escribir y conserva inválidos y negativos', () => {
  const format = freightProfitModule.formatFreightValueInput
  strictEqual(format(''), '')
  strictEqual(format('   '), '')
  strictEqual(format('999'), '999')
  strictEqual(format('1000'), '1.000')
  strictEqual(format('1.0000'), '10.000')
  strictEqual(format('10.0000'), '100.000')
  strictEqual(format('100.0000'), '1.000.000')
  strictEqual(format('1234567'), '1.234.567')
  strictEqual(format('1.000.000'), '1.000.000')
  strictEqual(format('0001234'), '1.234')
  strictEqual(format('1.234,5'), '1.234,5')
  strictEqual(format('-100'), '-100')
  strictEqual(format('abc'), 'abc')
  strictEqual(format('1.234.56'), '1.234.56')
  deepStrictEqual(readFreightValueInput(format('1000')), { status: 'valid', value: 1000 })
  deepStrictEqual(readFreightValueInput(format('1234567')), {
    status: 'valid',
    value: 1234567,
  })
})

test('formatFreightValueInputWithCaret conserva el cursor al editar al final o en el medio', () => {
  const withCaret = freightProfitModule.formatFreightValueInputWithCaret
  deepStrictEqual(withCaret('1000', 4), { value: '1.000', caret: 5 })
  deepStrictEqual(withCaret('1.0000', 6), { value: '10.000', caret: 6 })
  deepStrictEqual(withCaret('1000', 1), { value: '1.000', caret: 1 })
  deepStrictEqual(withCaret('1000', 2), { value: '1.000', caret: 3 })
  deepStrictEqual(withCaret('1234567', 3), { value: '1.234.567', caret: 4 })
  deepStrictEqual(withCaret('1000', null), { value: '1.000', caret: null })
  deepStrictEqual(withCaret('-100', 4), { value: '-100', caret: 4 })
  deepStrictEqual(withCaret('1.000.000', 5), { value: '1.000.000', caret: 5 })
})

test('monthlyProfitChartOf agrupa por fecha de entrega del mes y excluye valores faltantes', () => {
  const trips = [
    sampleTrip({
      id: 'diciembre-a',
      deliveryDate: '2026-12-10',
      origin: 'Maipú',
      destination: 'Rancagua',
      freightValue: 1000000,
      fuelLoads: [sampleFuelLoad({ id: 'carga-a', amount: 80000 })],
    }),
    sampleTrip({
      id: 'diciembre-b',
      deliveryDate: '2026-12-12',
      origin: 'Santiago',
      destination: 'Temuco',
      freightValue: 2000000,
      fuelLoads: [sampleFuelLoad({ id: 'carga-b', amount: 60000 })],
    }),
    sampleTrip({
      id: 'diciembre-sin-valor',
      deliveryDate: '2026-12-13',
      origin: 'SinValor',
      destination: 'Norte',
      freightValue: null,
    }),
    sampleTrip({
      id: 'sin-entrega',
      deliveryDate: null,
      origin: 'SinEntrega',
      destination: 'Sur',
      freightValue: 500000,
    }),
    sampleTrip({
      id: 'noviembre',
      deliveryDate: '2026-11-30',
      origin: 'MesAnterior',
      destination: 'Sur',
      freightValue: 500000,
    }),
  ]
  const expenses = [
    sampleExpense({ id: 'gasto-b', tripId: 'diciembre-b', amount: 40000, category: 'toll' }),
    sampleExpense({ id: 'gasto-a', tripId: 'diciembre-a', amount: 10000, category: 'other' }),
  ]

  deepStrictEqual(monthlyProfitChartOf(trips, expenses, december), {
    bars: [
      { tripId: 'diciembre-a', label: 'Maipú → Rancagua', utility: 693000 },
      { tripId: 'diciembre-b', label: 'Santiago → Temuco', utility: 1466000 },
    ],
    total: 2159000,
    missingFreightTrips: 1,
  })
})
