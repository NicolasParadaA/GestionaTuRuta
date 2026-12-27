import { deepStrictEqual, notStrictEqual, strictEqual } from 'node:assert'
import { test } from 'node:test'
import {
  filterMovements,
  filterMovementsByCategory,
  fuelMovementTitle,
  movementFilterLabels,
  movementFilters,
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
      sampleFuelLoad({
        id: 'c1',
        odometer: 120100,
        liters: 20,
        amount: 30000,
        paymentMethod: 'cash',
      }),
      sampleFuelLoad({ id: 'c2' }),
    ],
  }),
  sampleTrip({
    id: 'flete-b',
    date: '2026-06-01',
    origin: 'Talca',
    destination: '',
    fuelLoads: [
      sampleFuelLoad({ id: 'c3', liters: 5, amount: null, paymentMethod: 'shell' }),
    ],
  }),
  sampleTrip({
    id: 'flete-c',
    date: '',
    origin: '',
    destination: 'Temuco',
    fuelLoads: [
      sampleFuelLoad({ id: 'c4', odometer: 1, liters: 2, amount: 3, paymentMethod: null }),
    ],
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
    tripId: 'flete-inexistente',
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
    concept: 'Lavado',
    amount: 12000,
    category: 'other',
  }),
  sampleExpense({
    id: 'e4',
    tripId: 'flete-inexistente',
    date: '',
    concept: 'Pendiente',
    amount: 500,
    category: 'toll',
  }),
]

test('movementsOf incluye cargas con contenido y todos los gastos de fletes', () => {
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

test('movementsOf arma la carga de combustible con título, ruta, método y datos sin formatear', () => {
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
    paymentMethod: 'cash',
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
    paymentMethod: null,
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

test('movementFilters ofrece categorías y métodos con etiquetas exactas', () => {
  deepStrictEqual(movementFilters, ['all', 'toll', 'other', 'cash', 'shell', 'copec', 'missing'])
  deepStrictEqual(movementFilterLabels, {
    all: 'Todos',
    toll: 'Peajes',
    other: 'Otros',
    cash: 'Efectivo',
    shell: 'Shell',
    copec: 'Copec',
    missing: 'Falta especificar',
  })
})

test('filterMovements devuelve una copia con todos los movimientos para all', () => {
  const movements = movementsOf(trips(), expenses())
  const filtered = filterMovements(movements, 'all')
  deepStrictEqual(filtered, movements)
  notStrictEqual(filtered, movements)
})

test('filterMovements filtra gastos por categoría y cargas por método o método faltante', () => {
  const movements = movementsOf(trips(), expenses())
  deepStrictEqual(
    filterMovements(movements, 'toll').map((movement) => movement.id),
    ['expense:e1', 'expense:e4'],
  )
  deepStrictEqual(
    filterMovements(movements, 'other').map((movement) => movement.id),
    ['expense:e2', 'expense:e3'],
  )
  deepStrictEqual(
    filterMovements(movements, 'cash').map((movement) => movement.id),
    ['fuel:flete-a:c1'],
  )
  deepStrictEqual(
    filterMovements(movements, 'shell').map((movement) => movement.id),
    ['fuel:flete-b:c3'],
  )
  deepStrictEqual(
    filterMovements(movements, 'copec').map((movement) => movement.id),
    [],
  )
  deepStrictEqual(
    filterMovements(movements, 'missing').map((movement) => movement.id),
    ['fuel:flete-c:c4'],
  )
})

test('filterMovementsByCategory filtra solo gastos por la categoría del movimiento', () => {
  const movements = movementsOf(trips(), expenses())
  const all = filterMovementsByCategory(movements, 'all')
  deepStrictEqual(all, movements)
  notStrictEqual(all, movements)
  deepStrictEqual(
    filterMovementsByCategory(movements, 'toll').map((movement) => movement.id),
    ['expense:e1', 'expense:e4'],
  )
  deepStrictEqual(
    filterMovementsByCategory(movements, 'other').map((movement) => movement.id),
    ['expense:e2', 'expense:e3'],
  )
})
