import { deepStrictEqual, strictEqual } from 'node:assert'
import { test } from 'node:test'
import { fuelMovementTitle, movementsOf } from '../../src/features/fletes/domain/movements'
import { sampleExpense, sampleFuelLoad, sampleTrip } from './fixtures'

const trips = () => [
  sampleTrip({
    id: 'flete-a',
    date: '2026-05-01',
    deliveryDate: '2026-05-14',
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
    date: '2026-05-20',
    deliveryDate: '2026-06-01',
    origin: 'Talca',
    destination: '',
    fuelLoads: [
      sampleFuelLoad({ id: 'c3', liters: 5, amount: null, paymentMethod: 'shell' }),
    ],
  }),
  sampleTrip({
    id: 'flete-c',
    date: '2026-06-02',
    deliveryDate: null,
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
    tripId: '',
    date: '',
    concept: 'Pendiente',
    amount: 500,
    category: 'toll',
  }),
]

test('movementsOf incluye cargas con contenido y solo gastos de fletes activos', () => {
  const movements = movementsOf(trips(), expenses())
  strictEqual(movements.length, 5)
  deepStrictEqual(
    movements.map((movement) => movement.id).sort(),
    [
      'expense:e1',
      'expense:e3',
      'fuel:flete-a:c1',
      'fuel:flete-b:c3',
      'fuel:flete-c:c4',
    ],
  )
})

test('movementsOf excluye gastos generales o de fletes que no están activos', () => {
  const orphan = sampleExpense({
    id: 'e-huerfano',
    tripId: 'flete-inexistente',
    date: '2026-06-10',
    concept: 'Peaje huérfano',
    amount: 1000,
    category: 'toll',
  })
  const general = sampleExpense({
    id: 'e-general',
    tripId: '',
    date: '2026-06-10',
    concept: 'General',
    amount: 2000,
    category: 'other',
  })
  const movements = movementsOf([sampleTrip({ id: 'flete-a', deliveryDate: '2026-05-14' })], [
    orphan,
    general,
  ])
  deepStrictEqual(movements, [])
})

test('movementsOf ordena por fecha de entrega más reciente, conserva empates y deja los sin fecha al final', () => {
  const movements = movementsOf(trips(), expenses())
  deepStrictEqual(
    movements.map((movement) => movement.id),
    [
      'expense:e3',
      'fuel:flete-b:c3',
      'fuel:flete-a:c1',
      'expense:e1',
      'fuel:flete-c:c4',
    ],
  )
  deepStrictEqual(
    movements.map((movement) => movement.date),
    ['2026-06-02', '2026-06-01', '2026-05-14', '2026-05-14', ''],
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

test('movementsOf arma el gasto con su categoría como título, fecha de entrega heredada y ruta del flete', () => {
  const movements = movementsOf(trips(), expenses())
  const expense = movements.find((movement) => movement.id === 'expense:e1')
  deepStrictEqual(expense, {
    id: 'expense:e1',
    kind: 'expense',
    category: 'toll',
    title: 'Peajes',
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

test('movementsOf usa la etiqueta de cada categoría vigente y omite el detalle legado y fuel', () => {
  const trip = sampleTrip({ id: 'flete-categorias', deliveryDate: '2026-06-10' })
  const categoryExpenses = [
    sampleExpense({ id: 'repuesto', tripId: trip.id, date: '2026-06-10', concept: 'Filtro', category: 'parts' }),
    sampleExpense({ id: 'comida', tripId: trip.id, date: '2026-06-10', concept: 'Colación', category: 'food' }),
    sampleExpense({ id: 'otro', tripId: trip.id, date: '2026-06-10', concept: 'Varios', category: 'other' }),
    sampleExpense({ id: 'fuel-legado', tripId: trip.id, date: '2026-06-10', amount: 99999, category: 'fuel' }),
  ]

  deepStrictEqual(
    movementsOf([trip], categoryExpenses).map((movement) => ({
      id: movement.id,
      title: movement.title,
      category: movement.category,
    })),
    [
      { id: 'expense:repuesto', title: 'Repuestos', category: 'parts' },
      { id: 'expense:comida', title: 'Alimentación', category: 'food' },
      { id: 'expense:otro', title: 'Otros', category: 'other' },
    ],
  )
})

test('movementsOf usa la ruta completa, el extremo disponible o vacío', () => {
  const movements = movementsOf(trips(), expenses())
  strictEqual(
    movements.find((movement) => movement.id === 'fuel:flete-a:c1')?.route,
    'Santiago → Rancagua',
  )
  strictEqual(movements.find((movement) => movement.id === 'fuel:flete-b:c3')?.route, 'Talca')
  strictEqual(movements.find((movement) => movement.id === 'fuel:flete-c:c4')?.route, 'Temuco')
  strictEqual(movements.find((movement) => movement.id === 'expense:e3')?.route, 'Talca')
})

test('movementsOf normaliza fechas legadas y usa la entrega del flete, no su fecha de inicio', () => {
  const legacyTrip = sampleTrip({
    id: 'flete-legado',
    date: '10-04-2026',
    deliveryDate: '14-04-2026',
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
