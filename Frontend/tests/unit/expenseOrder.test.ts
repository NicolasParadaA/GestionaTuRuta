import { deepStrictEqual, notStrictEqual, strictEqual } from 'node:assert'
import { test } from 'node:test'
import {
  expenseEffectiveDateOf,
  sortExpensesNewestFirst,
  tripDeliveryDateOf,
  undatedStartOf,
} from '../../src/features/fletes/domain/expenseOrder'
import { sampleExpense, sampleTrip } from './fixtures'

const trips = () => [
  sampleTrip({ id: 'mayo', date: '2026-05-01', deliveryDate: '2026-05-14' }),
  sampleTrip({ id: 'legado', date: '01-06-2026', deliveryDate: '02-06-2026' }),
  sampleTrip({ id: 'sin-entrega', date: '2026-05-20', deliveryDate: null }),
]

test('tripDeliveryDateOf devuelve la fecha de entrega normalizada o vacío si falta o no existe', () => {
  strictEqual(tripDeliveryDateOf(sampleExpense({ tripId: 'legado' }), trips()), '2026-06-02')
  strictEqual(tripDeliveryDateOf(sampleExpense({ tripId: 'sin-entrega' }), trips()), '')
  strictEqual(tripDeliveryDateOf(sampleExpense({ tripId: 'inexistente' }), trips()), '')
})

test('expenseEffectiveDateOf usa la fecha propia normalizada sobre la de entrega', () => {
  const expense = sampleExpense({ tripId: 'mayo', date: '02-06-2026' })
  strictEqual(expenseEffectiveDateOf(expense, trips()), '2026-06-02')
})

test('expenseEffectiveDateOf hereda la fecha de entrega normalizada si no tiene propia', () => {
  strictEqual(
    expenseEffectiveDateOf(sampleExpense({ tripId: 'mayo', date: '' }), trips()),
    '2026-05-14',
  )
  strictEqual(
    expenseEffectiveDateOf(sampleExpense({ tripId: 'legado', date: '' }), trips()),
    '2026-06-02',
  )
  strictEqual(
    expenseEffectiveDateOf(sampleExpense({ tripId: 'mayo', date: 'fecha-invalida' }), trips()),
    '2026-05-14',
  )
})

test('expenseEffectiveDateOf devuelve vacío sin fecha propia ni de entrega', () => {
  strictEqual(
    expenseEffectiveDateOf(sampleExpense({ tripId: 'inexistente', date: '' }), trips()),
    '',
  )
  strictEqual(
    expenseEffectiveDateOf(sampleExpense({ tripId: 'sin-entrega', date: '' }), trips()),
    '',
  )
  strictEqual(
    expenseEffectiveDateOf(sampleExpense({ tripId: 'ineseistente', date: 'invalida' }), trips()),
    '',
  )
})

test('sortExpensesNewestFirst ordena por fecha efectiva de más reciente a más antigua', () => {
  const expenses = [
    sampleExpense({ id: 'mayo-propia', date: '2026-05-14', tripId: 'mayo' }),
    sampleExpense({ id: 'heredada-mayo', date: '', tripId: 'mayo' }),
    sampleExpense({ id: 'legado-junio', date: '', tripId: 'legado' }),
    sampleExpense({ id: 'propia-junio', date: '2026-06-10', tripId: 'mayo' }),
  ]
  deepStrictEqual(
    sortExpensesNewestFirst(expenses, trips()).map((expense) => expense.id),
    ['propia-junio', 'legado-junio', 'mayo-propia', 'heredada-mayo'],
  )
})

test('sortExpensesNewestFirst deja los gastos sin fecha al final con orden estable', () => {
  const expenses = [
    sampleExpense({ id: 'sin-fecha-1', tripId: 'inexistente', date: '' }),
    sampleExpense({ id: 'fechado', tripId: 'mayo', date: '2026-05-14' }),
    sampleExpense({ id: 'sin-fecha-2', tripId: 'sin-entrega', date: '' }),
  ]
  deepStrictEqual(
    sortExpensesNewestFirst(expenses, trips()).map((expense) => expense.id),
    ['fechado', 'sin-fecha-1', 'sin-fecha-2'],
  )
})

test('sortExpensesNewestFirst no muta la lista recibida', () => {
  const expenses = [
    sampleExpense({ id: 'antiguo', date: '2026-05-01', tripId: 'mayo' }),
    sampleExpense({ id: 'nuevo', date: '2026-06-01', tripId: 'mayo' }),
  ]
  const sorted = sortExpensesNewestFirst(expenses, trips())
  deepStrictEqual(
    expenses.map((expense) => expense.id),
    ['antiguo', 'nuevo'],
  )
  notStrictEqual(sorted, expenses)
})

test('undatedStartOf devuelve la posición del primer gasto sin fecha efectiva', () => {
  const dated = sampleExpense({ id: 'fechado', date: '2026-05-14', tripId: 'mayo' })
  const undated = sampleExpense({ id: 'sin-fecha', date: '', tripId: 'sin-entrega' })
  strictEqual(undatedStartOf([dated, dated, undated], trips()), 2)
  strictEqual(undatedStartOf([undated, dated], trips()), 0)
  strictEqual(undatedStartOf([dated], trips()), 1)
  strictEqual(undatedStartOf([], trips()), 0)
})
