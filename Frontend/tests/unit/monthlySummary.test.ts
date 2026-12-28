import { deepStrictEqual } from 'node:assert'
import { test } from 'node:test'
import { normalizeExpenseCategory } from '../../src/features/fletes/domain/expense'
import {
  monthlySummaryLabels,
  monthlySummaryOf,
} from '../../src/features/fletes/domain/monthlySummary'
import { sampleAdvance, sampleExpense, sampleFuelLoad, sampleTrip } from './fixtures'

const december = new Date(2026, 11, 15, 12, 0, 0)

test('monthlySummaryOf atribuye cargas y abonos de fletes del mes y gastos por su fecha efectiva', () => {
  const decTrip = sampleTrip({
    id: 'diciembre',
    date: '2026-11-20',
    deliveryDate: '2026-12-10',
    fuelLoads: [
      sampleFuelLoad({ id: 'carga-1', liters: 80, amount: 95000 }),
      sampleFuelLoad({ id: 'carga-2', liters: 40, amount: 43000 }),
    ],
    advances: [
      sampleAdvance({ id: 'abono-1', date: '2026-12-10', amount: 300000 }),
      sampleAdvance({ id: 'abono-2', date: '2026-12-11', amount: 130000 }),
    ],
  })
  const decStartTrip = sampleTrip({
    id: 'diciembre-inicio',
    date: '2026-11-25',
    deliveryDate: '2026-12-01',
    fuelLoads: [sampleFuelLoad({ id: 'carga-3', liters: 15, amount: 7600 })],
    advances: [sampleAdvance({ id: 'abono-3', date: '2026-12-01', amount: 50000 })],
  })
  const novTrip = sampleTrip({
    id: 'noviembre',
    date: '2026-11-30',
    deliveryDate: '2026-11-30',
    fuelLoads: [sampleFuelLoad({ id: 'carga-4', liters: 100, amount: 100000 })],
    advances: [sampleAdvance({ id: 'abono-4', date: '2026-11-30', amount: 999999 })],
  })
  const janTrip = sampleTrip({
    id: 'enero',
    date: '2027-01-01',
    deliveryDate: '2027-01-01',
    fuelLoads: [sampleFuelLoad({ id: 'carga-5', liters: 50, amount: 50000 })],
    advances: [sampleAdvance({ id: 'abono-5', date: '2027-01-01', amount: 888888 })],
  })
  const expenses = [
    sampleExpense({
      id: 'gasto-combustible-flete',
      tripId: 'diciembre',
      date: '',
      concept: 'Bencina bidón',
      amount: 8000,
      category: normalizeExpenseCategory('fuel'),
    }),
    sampleExpense({
      id: 'gasto-combustible-general',
      tripId: 'diciembre',
      date: '2026-12-05',
      concept: 'Combustible generador',
      amount: 1000,
      category: normalizeExpenseCategory('fuel'),
    }),
    sampleExpense({
      id: 'gasto-peaje-flete',
      tripId: 'diciembre',
      date: '',
      concept: 'Peaje',
      amount: 5000,
      category: 'toll',
    }),
    sampleExpense({
      id: 'gasto-otro-general',
      tripId: 'diciembre',
      date: '2026-12-31',
      concept: 'Almuerzo',
      amount: 2000,
      category: 'other',
    }),
    sampleExpense({
      id: 'gasto-noviembre',
      tripId: 'noviembre',
      date: '2026-11-30',
      concept: 'Peaje noviembre',
      amount: 99999,
      category: 'toll',
    }),
    sampleExpense({
      id: 'gasto-enero',
      tripId: 'enero',
      date: '2027-01-01',
      concept: 'Combustible enero',
      amount: 88888,
      category: normalizeExpenseCategory('fuel'),
    }),
    sampleExpense({
      id: 'gasto-propio-diciembre',
      tripId: 'noviembre',
      date: '2026-12-02',
      concept: 'Peaje de diciembre',
      amount: 3000,
      category: 'toll',
    }),
    sampleExpense({
      id: 'gasto-sin-monto',
      tripId: 'diciembre',
      date: '2026-12-10',
      concept: 'Sin monto',
      amount: null,
      category: 'toll',
    }),
  ]

  deepStrictEqual(
    monthlySummaryOf([decTrip, decStartTrip, novTrip, janTrip], expenses, december),
    {
      totalSpent: 155600,
      advancesReceived: 480000,
      fuelLiters: 135,
      fuelAmount: 145600,
      tollAndOtherAmount: 10000,
    },
  )
})

test('monthlySummaryOf suma todas las categorías vigentes como Gastos por categoría y excluye fuel legado', () => {
  deepStrictEqual(monthlySummaryLabels, {
    totalSpent: 'Total gastado este mes',
    advancesReceived: 'Abonos recibidos',
    fuel: 'Combustible',
    tollAndOther: 'Gastos por categoría',
  })

  const trip = sampleTrip({ id: 'flete-catalogo', deliveryDate: '2026-12-10' })
  const expenses = [
    sampleExpense({ id: 'peaje', tripId: trip.id, date: '2026-12-10', amount: 1000, category: 'toll' }),
    sampleExpense({ id: 'repuesto', tripId: trip.id, date: '2026-12-10', amount: 2000, category: 'parts' }),
    sampleExpense({ id: 'comida', tripId: trip.id, date: '2026-12-10', amount: 3000, category: 'food' }),
    sampleExpense({ id: 'otro', tripId: trip.id, date: '2026-12-10', amount: 4000, category: 'other' }),
    sampleExpense({
      id: 'fuel-legado',
      tripId: trip.id,
      date: '2026-12-10',
      amount: 99999,
      category: normalizeExpenseCategory('fuel'),
    }),
  ]

  deepStrictEqual(monthlySummaryOf([trip], expenses, december), {
    totalSpent: 10000,
    advancesReceived: 0,
    fuelLiters: 0,
    fuelAmount: 0,
    tollAndOtherAmount: 10000,
  })
})

test('monthlySummaryOf incluye los bordes del mes calendario local y excluye los vecinos', () => {
  const trips = [
    sampleTrip({
      id: 'inicio',
      date: '2026-12-01',
      deliveryDate: '2026-12-01',
      fuelLoads: [sampleFuelLoad({ liters: 3, amount: 2 })],
      advances: [sampleAdvance({ amount: 1 })],
    }),
    sampleTrip({
      id: 'fin',
      date: '2026-12-31',
      deliveryDate: '2026-12-31',
      fuelLoads: [sampleFuelLoad({ liters: 30, amount: 20 })],
      advances: [sampleAdvance({ amount: 10 })],
    }),
    sampleTrip({
      id: 'anterior',
      date: '2026-11-30',
      deliveryDate: '2026-11-30',
      fuelLoads: [sampleFuelLoad({ liters: 300, amount: 200 })],
      advances: [sampleAdvance({ amount: 100 })],
    }),
    sampleTrip({
      id: 'siguiente',
      date: '2027-01-01',
      deliveryDate: '2027-01-01',
      fuelLoads: [sampleFuelLoad({ liters: 3000, amount: 2000 })],
      advances: [sampleAdvance({ amount: 1000 })],
    }),
  ]

  deepStrictEqual(monthlySummaryOf(trips, [], december), {
    totalSpent: 22,
    advancesReceived: 11,
    fuelLiters: 33,
    fuelAmount: 22,
    tollAndOtherAmount: 0,
  })
})

test('monthlySummaryOf acepta fechas legadas y excluye gastos sin fecha de un flete inexistente', () => {
  const trip = sampleTrip({
    id: 'legado',
    date: '01-12-2026',
    deliveryDate: '10-12-2026',
    fuelLoads: [sampleFuelLoad({ liters: 10, amount: 10000 })],
    advances: [sampleAdvance({ amount: 20000 })],
  })
  const expenses = [
    sampleExpense({
      id: 'legado',
      tripId: 'legado',
      date: '05-12-2026',
      amount: 3000,
      category: 'toll',
    }),
    sampleExpense({
      id: 'sin-fecha',
      tripId: 'inexistente',
      date: '',
      amount: 4000,
      category: 'toll',
    }),
  ]

  deepStrictEqual(monthlySummaryOf([trip], expenses, december), {
    totalSpent: 13000,
    advancesReceived: 20000,
    fuelLiters: 10,
    fuelAmount: 10000,
    tollAndOtherAmount: 3000,
  })
})

test('monthlySummaryOf cuenta como cero los montos y litros sin completar', () => {
  const trip = sampleTrip({
    id: 'sin-montos',
    date: '2026-12-10',
    deliveryDate: '2026-12-10',
    fuelLoads: [sampleFuelLoad({ id: 'carga-sin-datos', liters: null, amount: null })],
    advances: [sampleAdvance({ amount: null })],
  })
  const expenses = [
    sampleExpense({
      id: 'gasto-sin-monto',
      tripId: 'sin-montos',
      date: '2026-12-10',
      amount: null,
      category: normalizeExpenseCategory('fuel'),
    }),
    sampleExpense({
      id: 'gasto-toll-sin-monto',
      tripId: 'sin-montos',
      date: '2026-12-11',
      amount: null,
      category: 'toll',
    }),
  ]

  deepStrictEqual(monthlySummaryOf([trip], expenses, december), {
    totalSpent: 0,
    advancesReceived: 0,
    fuelLiters: 0,
    fuelAmount: 0,
    tollAndOtherAmount: 0,
  })
})

test('monthlySummaryOf usa la fecha de entrega y deja en Sin fecha los fletes sin entrega', () => {
  const sinEntrega = sampleTrip({
    id: 'sin-entrega',
    date: '2026-12-10',
    deliveryDate: null,
    fuelLoads: [sampleFuelLoad({ liters: 500, amount: 50000 })],
    advances: [sampleAdvance({ date: '2026-12-10', amount: 70000 })],
  })
  const conEntrega = sampleTrip({
    id: 'con-entrega',
    date: '2026-11-20',
    deliveryDate: '2026-12-05',
    fuelLoads: [sampleFuelLoad({ liters: 10, amount: 10000 })],
    advances: [sampleAdvance({ date: '2026-12-03', amount: 20000 })],
  })
  const expenses = [
    sampleExpense({
      id: 'hereda-sin-entrega',
      tripId: 'sin-entrega',
      date: '',
      amount: 5000,
      category: 'toll',
    }),
    sampleExpense({
      id: 'propia-sin-entrega',
      tripId: 'sin-entrega',
      date: '2026-12-11',
      amount: 3000,
      category: 'other',
    }),
    sampleExpense({
      id: 'hereda-con-entrega',
      tripId: 'con-entrega',
      date: '',
      amount: 4000,
      category: 'toll',
    }),
  ]

  deepStrictEqual(monthlySummaryOf([sinEntrega, conEntrega], expenses, december), {
    totalSpent: 17000,
    advancesReceived: 90000,
    fuelLiters: 10,
    fuelAmount: 10000,
    tollAndOtherAmount: 7000,
  })
})
