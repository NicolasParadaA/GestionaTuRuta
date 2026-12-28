import { deepStrictEqual, notStrictEqual, strictEqual } from 'node:assert'
import { test } from 'node:test'
import {
  defaultExpenseFilters,
  expenseMethodFilterLabels,
  expenseMethodFilters,
  expenseSummaryOf,
  filterMovementsWithFilters,
  isDefaultExpenseFilters,
  matchesExpenseFilters,
  type ExpenseFilters,
} from '../../src/features/fletes/domain/expenseFilters'
import { movementsOf } from '../../src/features/fletes/domain/movements'
import { formatAggregateLiters } from '../../src/shared/lib/number'
import { sampleAdvance, sampleExpense, sampleFuelLoad, sampleTrip } from './fixtures'

const december = new Date(2026, 11, 15, 12, 0, 0)

const trips = () => [
  sampleTrip({
    id: 'flete-a',
    date: '2026-11-20',
    deliveryDate: '2026-12-10',
    fuelLoads: [
      sampleFuelLoad({ id: 'c1', liters: 100.4, amount: 50000, paymentMethod: 'cash' }),
      sampleFuelLoad({ id: 'c2', liters: 50, amount: 30000, paymentMethod: 'shell' }),
      sampleFuelLoad({ id: 'c3', liters: 25, amount: 10000, paymentMethod: null }),
    ],
    advances: [sampleAdvance({ id: 'abono-a', date: '2026-12-02', amount: 100000 })],
  }),
  sampleTrip({
    id: 'flete-b',
    date: '2026-12-12',
    deliveryDate: '2026-11-30',
    fuelLoads: [sampleFuelLoad({ id: 'c4', liters: 200, amount: 90000, paymentMethod: 'copec' })],
    advances: [sampleAdvance({ id: 'abono-b', date: '2026-11-30', amount: 70000 })],
  }),
  sampleTrip({
    id: 'flete-sin-entrega',
    date: '2026-12-05',
    deliveryDate: null,
    fuelLoads: [sampleFuelLoad({ id: 'c5', liters: 999, amount: 1, paymentMethod: 'cash' })],
  }),
]

const expenses = () => [
  sampleExpense({
    id: 'e-peaje',
    tripId: 'flete-a',
    date: '',
    concept: 'Peaje Angostura',
    amount: 18400,
    category: 'toll',
  }),
  sampleExpense({
    id: 'e-colacion',
    tripId: 'flete-a',
    date: '2026-12-31',
    concept: 'Colación',
    amount: 9500,
    category: 'food',
  }),
  sampleExpense({
    id: 'e-lavado',
    tripId: 'flete-a',
    date: '2026-12-01',
    concept: 'Lavado',
    amount: 12000,
    category: 'parts',
  }),
  sampleExpense({
    id: 'e-peaje-nov',
    tripId: 'flete-b',
    date: '',
    concept: 'Peaje noviembre',
    amount: 7000,
    category: 'toll',
  }),
]

const idsOf = (filters: ExpenseFilters): string[] =>
  filterMovementsWithFilters(movementsOf(trips(), expenses()), filters).map(
    (movement) => movement.id,
  )

test('defaultExpenseFilters parte en el mes calendario local y sin texto ni método', () => {
  deepStrictEqual(defaultExpenseFilters(december), {
    dateFrom: '2026-12-01',
    dateTo: '2026-12-31',
    query: '',
    method: 'all',
  })
  deepStrictEqual(defaultExpenseFilters(new Date(2028, 1, 10, 9, 0, 0)), {
    dateFrom: '2028-02-01',
    dateTo: '2028-02-29',
    query: '',
    method: 'all',
  })
})

test('expenseMethodFilters ofrece todos los métodos con etiquetas exactas', () => {
  deepStrictEqual(expenseMethodFilters, ['all', 'cash', 'shell', 'copec', 'missing'])
  deepStrictEqual(expenseMethodFilterLabels, {
    all: 'Todos los métodos',
    cash: 'Efectivo',
    shell: 'Shell',
    copec: 'Copec',
    missing: 'Falta especificar',
  })
})

test('isDefaultExpenseFilters distingue los filtros por defecto de cualquier cambio', () => {
  const defaults = defaultExpenseFilters(december)
  strictEqual(isDefaultExpenseFilters(defaults, december), true)
  strictEqual(isDefaultExpenseFilters({ ...defaults, query: 'peaje' }, december), false)
  strictEqual(isDefaultExpenseFilters({ ...defaults, method: 'cash' }, december), false)
  strictEqual(isDefaultExpenseFilters({ ...defaults, dateFrom: '2026-11-01' }, december), false)
  strictEqual(isDefaultExpenseFilters({ ...defaults, dateTo: '2027-01-31' }, december), false)
  strictEqual(isDefaultExpenseFilters({ ...defaults, dateFrom: '' }, december), false)
})

test('la lista filtrada usa la fecha de entrega de cargas y gastos y deja fuera lo ajeno al rango', () => {
  const defaults = defaultExpenseFilters(december)
  deepStrictEqual(idsOf(defaults), [
    'expense:e-colacion',
    'fuel:flete-a:c1',
    'fuel:flete-a:c2',
    'fuel:flete-a:c3',
    'expense:e-peaje',
    'expense:e-lavado',
  ])
})

test('el rango de fechas es inclusivo en ambos bordes y usa la fecha de entrega del flete', () => {
  const defaults = defaultExpenseFilters(december)
  deepStrictEqual(idsOf({ ...defaults, dateFrom: '2026-12-10', dateTo: '2026-12-10' }), [
    'fuel:flete-a:c1',
    'fuel:flete-a:c2',
    'fuel:flete-a:c3',
    'expense:e-peaje',
  ])
  deepStrictEqual(idsOf({ ...defaults, dateFrom: '2026-12-31', dateTo: '2026-12-31' }), [
    'expense:e-colacion',
  ])
  deepStrictEqual(idsOf({ ...defaults, dateFrom: '2026-12-01', dateTo: '2026-12-01' }), [
    'expense:e-lavado',
  ])
  // El 30-11-2026 es la entrega del flete B, no su fecha de inicio del 12-12-2026.
  deepStrictEqual(idsOf({ ...defaults, dateFrom: '2026-11-30', dateTo: '2026-11-30' }), [
    'fuel:flete-b:c4',
    'expense:e-peaje-nov',
  ])
})

test('el texto busca por la etiqueta de categoría sin distinguir mayúsculas ni tildes', () => {
  const defaults = defaultExpenseFilters(december)
  deepStrictEqual(idsOf({ ...defaults, query: 'peaje' }), ['expense:e-peaje'])
  deepStrictEqual(idsOf({ ...defaults, query: '  PEAJE  ' }), ['expense:e-peaje'])
  deepStrictEqual(idsOf({ ...defaults, query: 'alimentacion' }), ['expense:e-colacion'])
  deepStrictEqual(idsOf({ ...defaults, query: '  ALIMENTACIÓN  ' }), ['expense:e-colacion'])
  deepStrictEqual(idsOf({ ...defaults, query: 'repuestos' }), ['expense:e-lavado'])
  deepStrictEqual(idsOf({ ...defaults, query: 'Combustible' }), [
    'fuel:flete-a:c1',
    'fuel:flete-a:c2',
    'fuel:flete-a:c3',
  ])
  deepStrictEqual(idsOf({ ...defaults, query: 'colacion' }), [])
  deepStrictEqual(idsOf({ ...defaults, query: 'diesel' }), [
    'fuel:flete-a:c1',
    'fuel:flete-a:c2',
    'fuel:flete-a:c3',
  ])
})

test('el método filtra solo cargas por Efectivo, Shell, Copec o Falta especificar', () => {
  const defaults = defaultExpenseFilters(december)
  deepStrictEqual(idsOf({ ...defaults, method: 'cash' }), ['fuel:flete-a:c1'])
  deepStrictEqual(idsOf({ ...defaults, method: 'shell' }), ['fuel:flete-a:c2'])
  deepStrictEqual(idsOf({ ...defaults, method: 'copec' }), [])
  deepStrictEqual(idsOf({ ...defaults, method: 'missing' }), ['fuel:flete-a:c3'])
  deepStrictEqual(idsOf({ ...defaults, dateFrom: '', dateTo: '', method: 'copec' }), [
    'fuel:flete-b:c4',
  ])
})

test('los filtros se combinan entre sí y con el rango de fechas', () => {
  const defaults = defaultExpenseFilters(december)
  const combined: ExpenseFilters = {
    ...defaults,
    dateFrom: '2026-12-01',
    dateTo: '2026-12-10',
    query: 'combustible',
    method: 'shell',
  }
  deepStrictEqual(idsOf(combined), ['fuel:flete-a:c2'])
  deepStrictEqual(
    idsOf({ ...combined, query: 'peaje' }),
    [],
  )
})

test('sin rango de fechas se incluyen también los movimientos sin fecha', () => {
  const defaults = defaultExpenseFilters(december)
  const all = filterMovementsWithFilters(movementsOf(trips(), expenses()), {
    ...defaults,
    dateFrom: '',
    dateTo: '',
  })
  strictEqual(all.length, 9)
  strictEqual(all.some((movement) => movement.id === 'fuel:flete-sin-entrega:c5'), true)
  strictEqual(
    matchesExpenseFilters(
      all.find((movement) => movement.id === 'fuel:flete-sin-entrega:c5')!,
      { ...defaults, dateFrom: '', dateTo: '', method: 'cash' },
    ),
    true,
  )
  strictEqual(
    matchesExpenseFilters(
      all.find((movement) => movement.id === 'fuel:flete-sin-entrega:c5')!,
      defaults,
    ),
    false,
  )
})

test('expenseSummaryOf suma la lista filtrada, los litros crudos y los abonos por su fecha', () => {
  const defaults = defaultExpenseFilters(december)
  deepStrictEqual(expenseSummaryOf(trips(), expenses(), defaults), {
    totalSpent: 129900,
    advancesReceived: 100000,
    fuelLiters: 175.4,
    fuelAmount: 90000,
    tollAndOtherAmount: 39900,
  })
  strictEqual(
    formatAggregateLiters(expenseSummaryOf(trips(), expenses(), defaults).fuelLiters),
    '175 L',
  )
  deepStrictEqual(expenseSummaryOf(trips(), expenses(), { ...defaults, method: 'cash' }), {
    totalSpent: 50000,
    advancesReceived: 100000,
    fuelLiters: 100.4,
    fuelAmount: 50000,
    tollAndOtherAmount: 0,
  })
  deepStrictEqual(
    expenseSummaryOf(trips(), expenses(), { ...defaults, dateFrom: '', dateTo: '' }),
    {
      totalSpent: 226901,
      advancesReceived: 170000,
      fuelLiters: 1374.4,
      fuelAmount: 180001,
      tollAndOtherAmount: 46900,
    },
  )
})

test('expenseSummaryOf redondea los litros una sola vez al mostrar con miles es-CL', () => {
  const largeTrip = sampleTrip({
    id: 'litros-grandes',
    date: '2026-12-01',
    deliveryDate: '2026-12-10',
    fuelLoads: [
      sampleFuelLoad({ id: 'g1', liters: 325000.4, amount: 1000, paymentMethod: 'cash' }),
      sampleFuelLoad({ id: 'g2', liters: 250.4, amount: 2000, paymentMethod: 'cash' }),
    ],
  })
  const summary = expenseSummaryOf(
    [largeTrip],
    [],
    defaultExpenseFilters(december),
  )
  strictEqual(Math.abs(summary.fuelLiters - 325250.8) < 1e-9, true)
  strictEqual(formatAggregateLiters(summary.fuelLiters), '325.251 L')
})

test('filterMovementsWithFilters no muta la lista recibida', () => {
  const movements = movementsOf(trips(), expenses())
  const filtered = filterMovementsWithFilters(
    movements,
    defaultExpenseFilters(december),
  )
  notStrictEqual(filtered, movements)
  strictEqual(movements.length, 9)
})
