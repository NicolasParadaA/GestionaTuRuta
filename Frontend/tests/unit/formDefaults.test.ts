import { deepStrictEqual, strictEqual } from 'node:assert'
import { test } from 'node:test'
import * as advanceModule from '../../src/features/fletes/domain/advance'
import * as expenseModule from '../../src/features/fletes/domain/expense'
import * as fuelModule from '../../src/features/fletes/domain/fuelLoad'
import { monthlyBalanceOf } from '../../src/features/fletes/domain/monthlyBalance'
import { monthlyExpenseChartOf } from '../../src/features/fletes/domain/expenseChart'
import { movementsOf } from '../../src/features/fletes/domain/movements'
import { monthlySummaryOf } from '../../src/features/fletes/domain/monthlySummary'
import { realExpensesOf } from '../../src/features/fletes/domain/freightProfit'
import { balanceOf } from '../../src/features/fletes/domain/tripBalance'
import { newAdvance, newExpense, newFuelLoad } from '../../src/features/fletes/ui/formDrafts'
import { sampleTrip } from './fixtures'

const december = new Date(2026, 11, 15, 12, 0, 0)

test('los placeholders de categoría y método de pago usan los textos exactos', () => {
  strictEqual(expenseModule.expenseCategoryPlaceholder, 'Selecciona una categoría')
  strictEqual(fuelModule.fuelPaymentMethodPlaceholder, 'Selecciona el método de pago')
})

test('los borradores nuevos arrancan con categoría y método sin seleccionar', () => {
  const expense = newExpense('flete-1')
  strictEqual(expense.tripId, 'flete-1')
  strictEqual(expense.date, '')
  strictEqual(expense.concept, '')
  strictEqual(expense.amount, null)
  strictEqual(expense.category, null)
  strictEqual(expense.needsReview, false)

  const advance = newAdvance()
  strictEqual(advance.category, null)
  strictEqual(advance.date, '')
  strictEqual(advance.concept, '')
  strictEqual(advance.amount, null)

  const load = newFuelLoad()
  strictEqual(load.paymentMethod, null)
  strictEqual(load.fuelDate, '')
  strictEqual(load.fuelGuide, '')
  strictEqual(load.creditPaid, false)
  strictEqual(load.creditPaidAt, null)

  strictEqual(expenseModule.isContentfulExpense(expense), false)
  strictEqual(advanceModule.isContentfulAdvance(advance), false)
  strictEqual(fuelModule.isContentfulFuelLoad(load), false)
})

test('una categoría real vuelve contenido un gasto aunque los demás campos estén vacíos', () => {
  const base = newExpense('flete-1')
  strictEqual(expenseModule.isContentfulExpense({ ...base, category: 'toll' }), true)
  strictEqual(expenseModule.isContentfulExpense({ ...base, category: 'other' }), true)
  strictEqual(expenseModule.isContentfulExpense({ ...base, amount: 0 }), true)
  strictEqual(expenseModule.isContentfulExpense({ ...base, concept: 'Peaje' }), true)
  strictEqual(expenseModule.isContentfulExpense({ ...base, date: '2026-12-10' }), true)
})

test('un gasto con contenido sin categoría pide seleccionarla y el placeholder vacío no', () => {
  const empty = newExpense('flete-1')
  const missing = { ...empty, amount: 1000 }
  const toll = { ...missing, category: 'toll' as const }
  const other = { ...missing, category: 'other' as const, concept: 'Lavado' }

  strictEqual(expenseModule.expenseCategoryErrorOf(empty), null)
  strictEqual(
    expenseModule.expenseCategoryErrorOf(missing),
    expenseModule.expenseCategoryRequiredMessage,
  )
  strictEqual(expenseModule.expenseCategoryErrorOf(toll), null)
  strictEqual(expenseModule.expenseCategoryErrorOf(other), null)
  deepStrictEqual(
    expenseModule.invalidExpenseCategoryIdsOf([
      empty,
      missing,
      toll,
      { ...missing, id: 'otro-sin-categoria' },
    ]),
    [missing.id, 'otro-sin-categoria'],
  )
})

test('las filas placeholder vacías no aparecen en movimientos, saldos, resúmenes ni gráfica', () => {
  const trip = sampleTrip({
    id: 'flete-1',
    date: '2026-12-01',
    deliveryDate: '2026-12-10',
    fuelLoads: [newFuelLoad()],
    advances: [newAdvance()],
  })
  const expenses = [newExpense('flete-1')]

  deepStrictEqual(movementsOf([trip], expenses), [])
  deepStrictEqual(monthlySummaryOf([trip], expenses, december), {
    totalSpent: 0,
    advancesReceived: 0,
    fuelLiters: 0,
    fuelAmount: 0,
    tollAndOtherAmount: 0,
  })
  deepStrictEqual(monthlyBalanceOf([trip], expenses, december), {
    openingBalance: 0,
    advances: 0,
    expenses: 0,
    closingBalance: 0,
  })
  deepStrictEqual(monthlyExpenseChartOf([trip], expenses, december), {
    buckets: [],
    total: 0,
  })
  strictEqual(realExpensesOf('flete-1', trip.fuelLoads, expenses), 0)
  strictEqual(balanceOf(trip, expenses), 0)
})
