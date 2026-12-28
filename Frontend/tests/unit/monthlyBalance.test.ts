import { deepStrictEqual, strictEqual } from 'node:assert'
import { test } from 'node:test'
import { normalizeExpenseCategory } from '../../src/features/fletes/domain/expense'
import {
  advanceEffectiveDateOf,
  monthlyBalanceInRangeOf,
  monthlyBalanceLabels,
  monthlyBalanceOf,
} from '../../src/features/fletes/domain/monthlyBalance'
import { monthlySummaryOf } from '../../src/features/fletes/domain/monthlySummary'
import { formatMoney } from '../../src/shared/lib/number'
import { sampleAdvance, sampleExpense, sampleFuelLoad, sampleTrip } from './fixtures'

const december = new Date(2026, 11, 15, 12, 0, 0)
const january = new Date(2027, 0, 15, 12, 0, 0)
const february = new Date(2027, 1, 15, 12, 0, 0)

test('monthlyBalanceLabels usa los rótulos es-CL aprobados', () => {
  deepStrictEqual(monthlyBalanceLabels, {
    title: 'Saldo del mes',
    opening: 'Saldo inicial',
    advances: 'Abonos',
    expenses: 'Gastos',
    closing: 'Saldo final',
    carryoverNote: 'El saldo inicial arrastra automáticamente el sobrante o déficit de los meses anteriores.',
    undatedNote: 'Los movimientos sin fecha quedan fuera del saldo.',
  })
})

test('monthlyBalanceOf parte con saldo inicial $0 y resta gastos reales de los abonos', () => {
  const trip = sampleTrip({
    id: 'flete-diciembre',
    date: '2026-12-01',
    deliveryDate: '2026-12-10',
    fuelLoads: [
      sampleFuelLoad({ id: 'carga-1', amount: 50000 }),
      sampleFuelLoad({ id: 'carga-2', amount: 25000 }),
    ],
    advances: [sampleAdvance({ id: 'abono-1', date: '2026-12-03', amount: 200000 })],
  })
  const expenses = [
    sampleExpense({
      id: 'peaje',
      tripId: 'flete-diciembre',
      date: '2026-12-15',
      amount: 10000,
      category: 'toll',
    }),
    sampleExpense({
      id: 'otro-heredado',
      tripId: 'flete-diciembre',
      date: '',
      amount: 5000,
      category: 'other',
    }),
    sampleExpense({
      id: 'combustible-legado',
      tripId: 'flete-diciembre',
      date: '2026-12-10',
      amount: 999999,
      category: normalizeExpenseCategory('fuel'),
    }),
  ]

  deepStrictEqual(monthlyBalanceOf([trip], expenses, december), {
    openingBalance: 0,
    advances: 200000,
    expenses: 90000,
    closingBalance: 110000,
  })
  strictEqual(formatMoney(110000), '$110.000')
})

test('monthlyBalanceOf arrastra el sobrante entre meses aunque haya meses sin movimientos', () => {
  const novemberTrip = sampleTrip({
    id: 'flete-noviembre',
    date: '2026-11-01',
    deliveryDate: '2026-11-10',
    fuelLoads: [sampleFuelLoad({ id: 'carga-nov', amount: 30000 })],
    advances: [sampleAdvance({ id: 'abono-nov', date: '2026-11-05', amount: 100000 })],
  })
  const januaryTrip = sampleTrip({
    id: 'flete-enero',
    date: '2027-01-01',
    deliveryDate: '2027-01-20',
    advances: [sampleAdvance({ id: 'abono-ene', date: '2027-01-10', amount: 5000 })],
  })
  const expenses = [
    sampleExpense({
      id: 'peaje-nov',
      tripId: 'flete-noviembre',
      date: '2026-11-10',
      amount: 10000,
      category: 'toll',
    }),
    sampleExpense({
      id: 'otro-ene',
      tripId: 'flete-enero',
      date: '2027-01-15',
      amount: 25000,
      category: 'other',
    }),
  ]

  deepStrictEqual(monthlyBalanceOf([novemberTrip, januaryTrip], expenses, december), {
    openingBalance: 60000,
    advances: 0,
    expenses: 0,
    closingBalance: 60000,
  })
  deepStrictEqual(monthlyBalanceOf([novemberTrip, januaryTrip], expenses, january), {
    openingBalance: 60000,
    advances: 5000,
    expenses: 25000,
    closingBalance: 40000,
  })
  deepStrictEqual(monthlyBalanceOf([novemberTrip, januaryTrip], expenses, february), {
    openingBalance: 40000,
    advances: 0,
    expenses: 0,
    closingBalance: 40000,
  })
})

test('monthlyBalanceOf arrastra un déficit negativo y lo formatea como -$...', () => {
  const novemberTrip = sampleTrip({
    id: 'flete-noviembre',
    date: '2026-11-01',
    deliveryDate: '2026-11-10',
    fuelLoads: [sampleFuelLoad({ id: 'carga-nov', amount: 80000 })],
    advances: [sampleAdvance({ id: 'abono-nov', date: '2026-11-05', amount: 20000 })],
  })
  const decemberTrip = sampleTrip({
    id: 'flete-diciembre',
    date: '2026-12-01',
    deliveryDate: '2026-12-10',
    expenses: [],
  })
  const expenses = [
    sampleExpense({
      id: 'peaje-dic',
      tripId: 'flete-diciembre',
      date: '2026-12-12',
      amount: 20000,
      category: 'toll',
    }),
  ]

  const balance = monthlyBalanceOf([novemberTrip, decemberTrip], expenses, december)
  deepStrictEqual(balance, {
    openingBalance: -60000,
    advances: 0,
    expenses: 20000,
    closingBalance: -80000,
  })
  strictEqual(formatMoney(balance.openingBalance), '-$60.000')
  strictEqual(formatMoney(balance.closingBalance), '-$80.000')
})

test('abonos y gastos usan su fecha propia o la entrega, y las cargas usan la entrega', () => {
  const trip = sampleTrip({
    id: 'flete-cruce',
    date: '2026-12-01',
    deliveryDate: '2027-01-10',
    fuelLoads: [sampleFuelLoad({ id: 'carga', amount: 300 })],
    advances: [sampleAdvance({ id: 'abono', date: '', amount: 1000 })],
  })
  const expenses = [
    sampleExpense({
      id: 'peaje',
      tripId: 'flete-cruce',
      date: '',
      amount: 200,
      category: 'toll',
    }),
  ]

  strictEqual(advanceEffectiveDateOf(trip.advances[0]!, trip), '2027-01-10')
  deepStrictEqual(monthlyBalanceOf([trip], expenses, december), {
    openingBalance: 0,
    advances: 0,
    expenses: 0,
    closingBalance: 0,
  })
  deepStrictEqual(monthlyBalanceOf([trip], expenses, january), {
    openingBalance: 0,
    advances: 1000,
    expenses: 500,
    closingBalance: 500,
  })
})

test('una fecha de entrega faltante deja cargas y movimientos sin fecha fuera de los totales', () => {
  const sinEntrega = sampleTrip({
    id: 'sin-entrega',
    date: '2026-12-05',
    deliveryDate: null,
    fuelLoads: [sampleFuelLoad({ id: 'carga', amount: 500 })],
    advances: [
      sampleAdvance({ id: 'abono-propio', date: '2026-12-06', amount: 700 }),
      sampleAdvance({ id: 'abono-sin-fecha', date: '', amount: 900 }),
    ],
  })
  const expenses = [
    sampleExpense({
      id: 'gasto-propio',
      tripId: 'sin-entrega',
      date: '2026-12-07',
      amount: 300,
      category: 'other',
    }),
    sampleExpense({
      id: 'gasto-sin-fecha',
      tripId: 'sin-entrega',
      date: '',
      amount: 800,
      category: 'toll',
    }),
  ]

  deepStrictEqual(monthlyBalanceOf([sinEntrega], expenses, december), {
    openingBalance: 0,
    advances: 700,
    expenses: 300,
    closingBalance: 400,
  })
})

test('monthlyBalanceOf excluye gastos sin flete activo, generales y de fletes en papelera', () => {
  const activeTrip = sampleTrip({
    id: 'flete-activo',
    date: '2026-12-01',
    deliveryDate: '2026-12-10',
    advances: [sampleAdvance({ id: 'abono-activo', date: '2026-12-02', amount: 10000 })],
  })
  const expenses = [
    sampleExpense({
      id: 'peaje-activo',
      tripId: 'flete-activo',
      date: '2026-12-03',
      amount: 1000,
      category: 'toll',
    }),
    sampleExpense({
      id: 'otro-activo',
      tripId: 'flete-activo',
      date: '2026-12-04',
      amount: 500,
      category: 'other',
    }),
    sampleExpense({
      id: 'peaje-papelera',
      tripId: 'flete-papelera',
      date: '2026-12-05',
      amount: 9999,
      category: 'toll',
    }),
    sampleExpense({
      id: 'general',
      tripId: '',
      date: '2026-12-06',
      amount: 8888,
      category: 'other',
    }),
    sampleExpense({
      id: 'legado-combustible',
      tripId: 'flete-activo',
      date: '2026-12-07',
      amount: 7777,
      category: normalizeExpenseCategory('fuel'),
    }),
  ]

  deepStrictEqual(monthlyBalanceOf([activeTrip], expenses, december), {
    openingBalance: 0,
    advances: 10000,
    expenses: 1500,
    closingBalance: 8500,
  })
})

test('monthlyBalanceOf suma todas las categorías vigentes y excluye fuel legado', () => {
  const trip = sampleTrip({
    id: 'flete-catalogo',
    deliveryDate: '2026-12-10',
    advances: [sampleAdvance({ id: 'abono', date: '2026-12-02', amount: 20000 })],
  })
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

  deepStrictEqual(monthlyBalanceOf([trip], expenses, december), {
    openingBalance: 0,
    advances: 20000,
    expenses: 10000,
    closingBalance: 10000,
  })
})

test('monthlyBalanceInRangeOf arrastra lo anterior al rango, incluye bordes y excluye Sin fecha', () => {
  const octoberTrip = sampleTrip({
    id: 'flete-octubre',
    date: '2026-10-01',
    deliveryDate: '2026-10-10',
    fuelLoads: [sampleFuelLoad({ id: 'carga-oct', amount: 20000 })],
    advances: [sampleAdvance({ id: 'abono-oct', date: '2026-10-05', amount: 100000 })],
  })
  const novemberTrip = sampleTrip({
    id: 'flete-noviembre',
    date: '2026-11-01',
    deliveryDate: '2026-11-10',
    advances: [sampleAdvance({ id: 'abono-nov', date: '2026-11-05', amount: 5000 })],
  })
  const decemberTrip = sampleTrip({
    id: 'flete-diciembre',
    date: '2026-12-01',
    deliveryDate: '2026-12-10',
    fuelLoads: [sampleFuelLoad({ id: 'carga-dic', amount: 10000 })],
    advances: [sampleAdvance({ id: 'abono-dic', date: '2026-12-05', amount: 30000 })],
  })
  const undatedTrip = sampleTrip({
    id: 'flete-sin-fecha',
    date: '2026-12-01',
    deliveryDate: null,
    fuelLoads: [sampleFuelLoad({ id: 'carga-sin-fecha', amount: 99999 })],
    advances: [
      sampleAdvance({ id: 'abono-sin-fecha', date: '', amount: 88888 }),
      sampleAdvance({ id: 'abono-con-fecha', date: '2026-12-20', amount: 0 }),
    ],
  })
  const expenses = [
    sampleExpense({
      id: 'peaje-oct',
      tripId: 'flete-octubre',
      date: '2026-10-15',
      amount: 10000,
      category: 'toll',
    }),
    sampleExpense({
      id: 'otro-nov',
      tripId: 'flete-noviembre',
      date: '2026-11-20',
      amount: 25000,
      category: 'other',
    }),
    sampleExpense({
      id: 'gasto-sin-fecha',
      tripId: 'flete-sin-fecha',
      date: '',
      amount: 77777,
      category: 'toll',
    }),
    sampleExpense({
      id: 'gasto-con-fecha',
      tripId: 'flete-sin-fecha',
      date: '2026-12-15',
      amount: 11111,
      category: 'other',
    }),
  ]
  const trips = [octoberTrip, novemberTrip, decemberTrip, undatedTrip]

  deepStrictEqual(
    monthlyBalanceInRangeOf(trips, expenses, '2026-12-01', '2026-12-31'),
    {
      openingBalance: 50000,
      advances: 30000,
      expenses: 21111,
      closingBalance: 58889,
    },
  )
  deepStrictEqual(
    monthlyBalanceInRangeOf(trips, expenses, '2026-11-01', '2026-11-30'),
    {
      openingBalance: 70000,
      advances: 5000,
      expenses: 25000,
      closingBalance: 50000,
    },
  )
  deepStrictEqual(
    monthlyBalanceInRangeOf(trips, expenses, '2026-10-01', '2026-10-31'),
    {
      openingBalance: 0,
      advances: 100000,
      expenses: 30000,
      closingBalance: 70000,
    },
  )
  deepStrictEqual(monthlyBalanceInRangeOf(trips, expenses, '', ''), {
    openingBalance: 0,
    advances: 135000,
    expenses: 76111,
    closingBalance: 58889,
  })
})

test('monthlySummaryOf conserva su resumen y agrega el saldo mensual solo cuando se pide', () => {
  const trip = sampleTrip({
    id: 'flete',
    date: '2026-12-01',
    deliveryDate: '2026-12-10',
    fuelLoads: [sampleFuelLoad({ id: 'carga', liters: 10, amount: 10000 })],
    advances: [sampleAdvance({ id: 'abono', date: '2026-12-02', amount: 50000 })],
  })

  const plain = monthlySummaryOf([trip], [], december)
  deepStrictEqual(plain, {
    totalSpent: 10000,
    advancesReceived: 50000,
    fuelLiters: 10,
    fuelAmount: 10000,
    tollAndOtherAmount: 0,
  })
  strictEqual('balance' in plain, false)

  const withBalance = monthlySummaryOf([trip], [], december, { includeBalance: true })
  deepStrictEqual(withBalance, {
    totalSpent: 10000,
    advancesReceived: 50000,
    fuelLiters: 10,
    fuelAmount: 10000,
    tollAndOtherAmount: 0,
    balance: {
      openingBalance: 0,
      advances: 50000,
      expenses: 10000,
      closingBalance: 40000,
    },
  })
})
