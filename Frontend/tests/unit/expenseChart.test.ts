import { deepStrictEqual, strictEqual } from 'node:assert'
import { test } from 'node:test'
import { normalizeExpenseCategory } from '../../src/features/fletes/domain/expense'
import {
  expenseChartLabels,
  monthlyExpenseChartOf,
} from '../../src/features/fletes/domain/expenseChart'
import { monthlyBalanceOf } from '../../src/features/fletes/domain/monthlyBalance'
import { monthlySummaryOf } from '../../src/features/fletes/domain/monthlySummary'
import { sampleExpense, sampleFuelLoad, sampleTrip } from './fixtures'

const december = new Date(2026, 11, 15, 12, 0, 0)
const january = new Date(2027, 0, 15, 12, 0, 0)

test('monthlyExpenseChartOf agrupa combustible no crédito y separa categorías; excluye Shell y Copec del mes', () => {
  const trip = sampleTrip({
    id: 'flete-diciembre',
    date: '2026-12-01',
    deliveryDate: '2026-12-10',
    fuelLoads: [
      sampleFuelLoad({ id: 'efectivo', amount: 30000, paymentMethod: 'cash' }),
      sampleFuelLoad({ id: 'shell', amount: 20000, paymentMethod: 'shell' }),
      sampleFuelLoad({ id: 'copec', amount: 10000, paymentMethod: 'copec' }),
    ],
  })
  const expenses = [
    sampleExpense({
      id: 'peaje',
      tripId: 'flete-diciembre',
      date: '2026-12-12',
      amount: 5000,
      category: 'toll',
    }),
    sampleExpense({
      id: 'otro',
      tripId: 'flete-diciembre',
      date: '',
      amount: 7000,
      category: 'other',
    }),
  ]

  const chart = monthlyExpenseChartOf([trip], expenses, december)

  deepStrictEqual(
    chart.buckets.map((bucket) => ({ label: bucket.label, amount: bucket.amount })),
    [
      { label: 'Efectivo', amount: 30000 },
      { label: 'Peajes', amount: 5000 },
      { label: 'Otros', amount: 7000 },
    ],
  )
  strictEqual(
    chart.total,
    chart.buckets.reduce((sum, bucket) => sum + bucket.amount, 0),
  )
  strictEqual(chart.total, 42000)
  strictEqual(chart.total, monthlyBalanceOf([trip], expenses, december).expenses)
  strictEqual(chart.total, monthlySummaryOf([trip], expenses, december).totalSpent)
})

test('monthlyExpenseChartOf agrupa todas las categorías vigentes en el catálogo estático', () => {
  const trip = sampleTrip({ id: 'flete-catalogo', deliveryDate: '2026-12-10' })
  const expenses = [
    sampleExpense({ id: 'peaje', tripId: trip.id, date: '2026-12-10', amount: 1000, category: 'toll' }),
    sampleExpense({ id: 'repuesto', tripId: trip.id, date: '2026-12-10', amount: 2000, category: 'parts' }),
    sampleExpense({ id: 'comida', tripId: trip.id, date: '2026-12-10', amount: 3000, category: 'food' }),
    sampleExpense({ id: 'pasaje', tripId: trip.id, date: '2026-12-10', amount: 3500, category: 'fares' }),
    sampleExpense({ id: 'otro', tripId: trip.id, date: '2026-12-10', amount: 4000, category: 'other' }),
    sampleExpense({
      id: 'fuel-legado',
      tripId: trip.id,
      date: '2026-12-10',
      amount: 99999,
      category: normalizeExpenseCategory('fuel'),
    }),
  ]

  deepStrictEqual(monthlyExpenseChartOf([trip], expenses, december), {
    buckets: [
      { id: 'toll', label: 'Peajes', amount: 1000 },
      { id: 'parts', label: 'Repuestos', amount: 2000 },
      { id: 'food', label: 'Alimentación', amount: 3000 },
      { id: 'fares', label: 'Pasajes', amount: 3500 },
      { id: 'other', label: 'Otros', amount: 4000 },
    ],
    total: 13500,
  })
})

test('monthlyExpenseChartOf usa la fecha de entrega para cargas y la fecha propia o de entrega para gastos', () => {
  const trip = sampleTrip({
    id: 'flete-cruce',
    date: '2026-12-20',
    deliveryDate: '2027-01-10',
    fuelLoads: [sampleFuelLoad({ id: 'carga', amount: 40000, paymentMethod: 'cash' })],
  })
  const expenses = [
    sampleExpense({
      id: 'peaje-propio',
      tripId: 'flete-cruce',
      date: '2026-12-15',
      amount: 3000,
      category: 'toll',
    }),
    sampleExpense({
      id: 'otro-entrega',
      tripId: 'flete-cruce',
      date: '',
      amount: 2000,
      category: 'other',
    }),
  ]

  const decemberChart = monthlyExpenseChartOf([trip], expenses, december)
  deepStrictEqual(
    decemberChart.buckets.map((bucket) => ({ label: bucket.label, amount: bucket.amount })),
    [{ label: 'Peajes', amount: 3000 }],
  )
  strictEqual(decemberChart.total, 3000)

  const januaryChart = monthlyExpenseChartOf([trip], expenses, january)
  deepStrictEqual(
    januaryChart.buckets.map((bucket) => ({ label: bucket.label, amount: bucket.amount })),
    [
      { label: 'Efectivo', amount: 40000 },
      { label: 'Otros', amount: 2000 },
    ],
  )
  strictEqual(januaryChart.total, 42000)
})

test('monthlyExpenseChartOf ignora gastos legados de categoría fuel para no duplicar cargas', () => {
  const trip = sampleTrip({
    id: 'flete-diciembre',
    date: '2026-12-01',
    deliveryDate: '2026-12-10',
    fuelLoads: [sampleFuelLoad({ id: 'carga', amount: 10000, paymentMethod: 'cash' })],
  })
  const expenses = [
    sampleExpense({
      id: 'combustible-legado',
      tripId: 'flete-diciembre',
      date: '2026-12-10',
      amount: 999999,
      category: normalizeExpenseCategory('fuel'),
    }),
  ]

  const chart = monthlyExpenseChartOf([trip], expenses, december)
  deepStrictEqual(
    chart.buckets.map((bucket) => ({ label: bucket.label, amount: bucket.amount })),
    [{ label: 'Efectivo', amount: 10000 }],
  )
  strictEqual(chart.total, 10000)
})

test('monthlyExpenseChartOf solo suma gastos de fletes activos y excluye huérfanos y generales', () => {
  const activeTrip = sampleTrip({
    id: 'flete-activo',
    date: '2026-12-01',
    deliveryDate: '2026-12-10',
    fuelLoads: [sampleFuelLoad({ id: 'carga', amount: 8000, paymentMethod: 'cash' })],
  })
  const expenses = [
    sampleExpense({
      id: 'peaje-activo',
      tripId: 'flete-activo',
      date: '2026-12-05',
      amount: 1000,
      category: 'toll',
    }),
    sampleExpense({
      id: 'peaje-papelera',
      tripId: 'flete-papelera',
      date: '2026-12-05',
      amount: 5000,
      category: 'toll',
    }),
    sampleExpense({
      id: 'gasto-general',
      tripId: '',
      date: '2026-12-05',
      amount: 7000,
      category: 'other',
    }),
  ]

  const chart = monthlyExpenseChartOf([activeTrip], expenses, december)
  deepStrictEqual(
    chart.buckets.map((bucket) => ({ label: bucket.label, amount: bucket.amount })),
    [
      { label: 'Efectivo', amount: 8000 },
      { label: 'Peajes', amount: 1000 },
    ],
  )
  strictEqual(chart.total, 9000)
})

test('monthlyExpenseChartOf excluye movimientos sin fecha o con entrega faltante', () => {
  const undatedTrip = sampleTrip({
    id: 'flete-sin-entrega',
    date: '2026-12-01',
    deliveryDate: null,
    fuelLoads: [sampleFuelLoad({ id: 'carga-sin-fecha', amount: 25000, paymentMethod: 'cash' })],
  })
  const expenses = [
    sampleExpense({
      id: 'peaje-sin-fecha',
      tripId: 'flete-sin-entrega',
      date: '',
      amount: 4000,
      category: 'toll',
    }),
    sampleExpense({
      id: 'otro-con-fecha',
      tripId: 'flete-sin-entrega',
      date: '2026-12-08',
      amount: 1500,
      category: 'other',
    }),
  ]

  const chart = monthlyExpenseChartOf([undatedTrip], expenses, december)
  deepStrictEqual(
    chart.buckets.map((bucket) => ({ label: bucket.label, amount: bucket.amount })),
    [{ label: 'Otros', amount: 1500 }],
  )
  strictEqual(chart.total, 1500)
})

test('monthlyExpenseChartOf incluye Falta especificar cuando una carga no tiene método de pago', () => {
  const trip = sampleTrip({
    id: 'flete-diciembre',
    date: '2026-12-01',
    deliveryDate: '2026-12-10',
    fuelLoads: [
      sampleFuelLoad({ id: 'sin-metodo', amount: 15000, paymentMethod: null }),
      sampleFuelLoad({ id: 'efectivo', amount: 5000, paymentMethod: 'cash' }),
    ],
  })

  const chart = monthlyExpenseChartOf([trip], [], december)
  deepStrictEqual(
    chart.buckets.map((bucket) => ({ label: bucket.label, amount: bucket.amount })),
    [
      { label: 'Efectivo', amount: 5000 },
      { label: 'Falta especificar', amount: 15000 },
    ],
  )
  strictEqual(chart.total, 20000)
})

test('monthlyExpenseChartOf devuelve una gráfica vacía cuando el mes no tiene gastos', () => {
  const novemberTrip = sampleTrip({
    id: 'flete-noviembre',
    date: '2026-11-01',
    deliveryDate: '2026-11-10',
    fuelLoads: [sampleFuelLoad({ id: 'carga', amount: 30000, paymentMethod: 'shell' })],
  })

  deepStrictEqual(monthlyExpenseChartOf([], [], december), { buckets: [], total: 0 })
  deepStrictEqual(monthlyExpenseChartOf([novemberTrip], [], december), {
    buckets: [],
    total: 0,
  })
})

test('expenseChartLabels usa los textos es-CL aprobados', () => {
  deepStrictEqual(expenseChartLabels, {
    title: 'Gastos del mes',
    total: 'Total del mes',
    empty: 'No hay gastos registrados este mes',
  })
})
