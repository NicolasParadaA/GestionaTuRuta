import { deepStrictEqual, notStrictEqual, strictEqual } from 'node:assert'
import { test } from 'node:test'
import {
  filterMovementsByCategory,
  fuelMovementTitle,
  movementsOf,
} from '../../src/features/fletes/domain/movements'
import { sampleExpense, sampleFuelLoad, sampleTrip } from './fixtures'

const trips = () => [
  sampleTrip({
    id: 'flete-a',
    date: '2026-05-14',
    origin: 'Santiago',
    destination: 'Rancagua',
    fuelLoads: [
      sampleFuelLoad({ id: 'c1', odometer: 120100, liters: 20, amount: 30000 }),
      sampleFuelLoad({ id: 'c2' }),
    ],
  }),
  sampleTrip({
    id: 'flete-b',
    date: '2026-06-01',
    origin: 'Talca',
    destination: '',
    fuelLoads: [sampleFuelLoad({ id: 'c3', liters: 5, amount: null })],
  }),
  sampleTrip({
    id: 'flete-c',
    date: '',
    origin: '',
    destination: 'Temuco',
    fuelLoads: [sampleFuelLoad({ id: 'c4', odometer: 1, liters: 2, amount: 3 })],
  }),
]

const expenses = () => [
  sampleExpense({
    id: 'e1',
    tripId: 'flete-a',
    date: '',
    concept: 'Peaje',
    amount: 4000,
    category: 'toll',
  }),
  sampleExpense({
    id: 'e2',
    tripId: null,
    date: '2026-06-10',
    concept: 'Almuerzo',
    amount: null,
    category: 'other',
    needsReview: true,
  }),
  sampleExpense({
    id: 'e3',
    tripId: 'flete-b',
    date: '2026-06-02',
    concept: 'Bencina',
    amount: 12000,
    category: 'fuel',
  }),
  sampleExpense({
    id: 'e4',
    tripId: null,
    date: '',
    concept: 'Pendiente',
    amount: 500,
    category: 'toll',
  }),
]

test('movementsOf incluye cargas con contenido y todos los gastos, incluidos los generales', () => {
  const movements = movementsOf(trips(), expenses())
  strictEqual(movements.length, 7)
  deepStrictEqual(
    movements.map((movement) => movement.id).sort(),
    [
      'expense:e1',
      'expense:e2',
      'expense:e3',
      'expense:e4',
      'fuel:flete-a:c1',
      'fuel:flete-b:c3',
      'fuel:flete-c:c4',
    ],
  )
})

test('movementsOf ordena por fecha más reciente, conserva empates por origen y deja los sin fecha al final', () => {
  const movements = movementsOf(trips(), expenses())
  deepStrictEqual(
    movements.map((movement) => movement.id),
    [
      'expense:e2',
      'expense:e3',
      'fuel:flete-b:c3',
      'fuel:flete-a:c1',
      'expense:e1',
      'fuel:flete-c:c4',
      'expense:e4',
    ],
  )
  deepStrictEqual(
    movements.map((movement) => movement.date),
    ['2026-06-10', '2026-06-02', '2026-06-01', '2026-05-14', '2026-05-14', '', ''],
  )
})

test('movementsOf arma la carga de combustible con título, ruta y datos sin formatear', () => {
  const movements = movementsOf(trips(), expenses())
  const fuel = movements.find((movement) => movement.id === 'fuel:flete-a:c1')
  strictEqual(fuelMovementTitle, 'Diésel')
  deepStrictEqual(fuel, {
    id: 'fuel:flete-a:c1',
    kind: 'fuel',
    category: 'fuel',
    title: fuelMovementTitle,
    date: '2026-05-14',
    route: 'Santiago → Rancagua',
    amount: 30000,
    liters: 20,
    needsReview: false,
    tripId: 'flete-a',
    loadId: 'c1',
    expenseId: null,
  })
})

test('movementsOf arma el gasto con su categoría, fecha efectiva y ruta del flete', () => {
  const movements = movementsOf(trips(), expenses())
  const expense = movements.find((movement) => movement.id === 'expense:e1')
  deepStrictEqual(expense, {
    id: 'expense:e1',
    kind: 'expense',
    category: 'toll',
    title: 'Peaje',
    date: '2026-05-14',
    route: 'Santiago → Rancagua',
    amount: 4000,
    liters: null,
    needsReview: false,
    tripId: 'flete-a',
    loadId: null,
    expenseId: 'e1',
  })
})

test('movementsOf usa la ruta completa, el extremo disponible o vacío', () => {
  const movements = movementsOf(trips(), expenses())
  strictEqual(
    movements.find((movement) => movement.id === 'fuel:flete-a:c1')?.route,
    'Santiago → Rancagua',
  )
  strictEqual(movements.find((movement) => movement.id === 'fuel:flete-b:c3')?.route, 'Talca')
  strictEqual(movements.find((movement) => movement.id === 'fuel:flete-c:c4')?.route, 'Temuco')
  strictEqual(movements.find((movement) => movement.id === 'expense:e2')?.route, '')
})

test('movementsOf normaliza fechas legadas del flete y del gasto y aplica la fecha efectiva', () => {
  const legacyTrip = sampleTrip({
    id: 'flete-legado',
    date: '14-04-2026',
    fuelLoads: [sampleFuelLoad({ id: 'c-legado', odometer: 1, liters: 2, amount: 3 })],
  })
  const legacyExpense = sampleExpense({
    id: 'e-legado',
    tripId: 'flete-legado',
    date: '02-04-2026',
    concept: 'Peaje legado',
    amount: 1000,
    category: 'toll',
  })
  const fallbackExpense = sampleExpense({
    id: 'e-heredado',
    tripId: 'flete-legado',
    date: '',
    concept: 'Peaje heredado',
    amount: 2000,
    category: 'toll',
  })

  const movements = movementsOf([legacyTrip], [legacyExpense, fallbackExpense])
  strictEqual(
    movements.find((movement) => movement.id === 'fuel:flete-legado:c-legado')?.date,
    '2026-04-14',
  )
  strictEqual(
    movements.find((movement) => movement.id === 'expense:e-legado')?.date,
    '2026-04-02',
  )
  strictEqual(
    movements.find((movement) => movement.id === 'expense:e-heredado')?.date,
    '2026-04-14',
  )
})

test('filterMovementsByCategory devuelve una copia con todos los movimientos para all', () => {
  const movements = movementsOf(trips(), expenses())
  const filtered = filterMovementsByCategory(movements, 'all')
  deepStrictEqual(filtered, movements)
  notStrictEqual(filtered, movements)
})

test('filterMovementsByCategory filtra por la categoría del movimiento', () => {
  const movements = movementsOf(trips(), expenses())
  deepStrictEqual(
    filterMovementsByCategory(movements, 'fuel').map((movement) => movement.id),
    ['expense:e3', 'fuel:flete-b:c3', 'fuel:flete-a:c1', 'fuel:flete-c:c4'],
  )
  deepStrictEqual(
    filterMovementsByCategory(movements, 'toll').map((movement) => movement.id),
    ['expense:e1', 'expense:e4'],
  )
  deepStrictEqual(
    filterMovementsByCategory(movements, 'other').map((movement) => movement.id),
    ['expense:e2'],
  )
})
