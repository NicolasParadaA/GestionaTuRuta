import { strictEqual } from 'node:assert'
import { test } from 'node:test'
import { normalizeExpenseCategory } from '../../src/features/fletes/domain/expense'
import { balanceOf } from '../../src/features/fletes/domain/tripBalance'
import { sampleAdvance, sampleExpense, sampleTrip } from './fixtures'

test('balanceOf resta los gastos del flete a sus abonos', () => {
  const trip = sampleTrip({
    id: 'flete-1',
    advances: [sampleAdvance({ amount: 300000 })],
  })
  const expenses = [
    sampleExpense({ id: 'gasto-1', tripId: 'flete-1', concept: 'Peaje', amount: 4000, category: 'toll' }),
    sampleExpense({ id: 'gasto-2', tripId: 'flete-1', concept: 'Almuerzo', amount: 94000, category: 'food' }),
  ]
  strictEqual(balanceOf(trip, expenses), 202000)
})

test('balanceOf ignora gastos de otros fletes y gastos legados de combustible', () => {
  const trip = sampleTrip({
    id: 'flete-1',
    advances: [sampleAdvance({ amount: 100000 })],
  })
  const expenses = [
    sampleExpense({ id: 'propio', tripId: 'flete-1', amount: 10000 }),
    sampleExpense({
      id: 'legado-combustible',
      tripId: 'flete-1',
      amount: 50000,
      category: normalizeExpenseCategory('fuel'),
    }),
    sampleExpense({ id: 'otro', tripId: 'flete-2', amount: 25000 }),
  ]
  strictEqual(balanceOf(trip, expenses), 90000)
})

test('balanceOf resta las cargas de combustible del flete', () => {
  const trip = sampleTrip({
    id: 'flete-1',
    advances: [sampleAdvance({ amount: 300000 })],
    fuelLoads: [
      {
        id: 'carga-1',
        odometer: 1,
        liters: 10,
        amount: 100000,
        paymentMethod: 'cash',
        fuelDate: '2024-05-10',
        fuelGuide: 'G-1',
        creditPaid: false,
        creditPaidAt: null,
      },
      {
        id: 'carga-2',
        odometer: 2,
        liters: null,
        amount: null,
        paymentMethod: null,
        fuelDate: '',
        fuelGuide: '',
        creditPaid: false,
        creditPaidAt: null,
      },
    ],
  })
  const expenses = [sampleExpense({ id: 'propio', tripId: 'flete-1', amount: 50000 })]
  strictEqual(balanceOf(trip, expenses), 150000)
})

test('balanceOf cuenta como cero los abonos y gastos con monto null', () => {
  const trip = sampleTrip({
    id: 'flete-1',
    advances: [
      sampleAdvance({ id: 'abono-1', amount: 300000 }),
      sampleAdvance({ id: 'abono-2', amount: null }),
    ],
  })
  const expenses = [
    sampleExpense({ id: 'gasto-1', tripId: 'flete-1', amount: 98000 }),
    sampleExpense({ id: 'gasto-2', tripId: 'flete-1', amount: null }),
  ]
  strictEqual(balanceOf(trip, expenses), 202000)
})

test('balanceOf devuelve saldo negativo cuando los gastos superan a los abonos', () => {
  const trip = sampleTrip({
    id: 'flete-1',
    advances: [sampleAdvance({ amount: 100000 })],
  })
  const expenses = [sampleExpense({ id: 'gasto-1', tripId: 'flete-1', amount: 160000 })]
  strictEqual(balanceOf(trip, expenses), -60000)
})

test('balanceOf devuelve cero sin abonos ni gastos del flete', () => {
  strictEqual(balanceOf(sampleTrip({ id: 'flete-1' }), []), 0)
})
