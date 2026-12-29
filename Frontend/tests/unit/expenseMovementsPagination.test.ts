import { deepStrictEqual, strictEqual } from 'node:assert'
import { test } from 'node:test'
import {
  EXPENSE_MOVEMENTS_DESKTOP_PAGE_SIZE,
  EXPENSE_MOVEMENTS_PAGE_SIZE,
  expenseMovementsPageOf,
  expenseMovementsPageSizeOf,
} from '../../src/features/fletes/domain/expenseMovementsPage'
import type { Movement } from '../../src/features/fletes/domain/movements'

const sampleMovement = (id: string): Movement => ({
  id: `expense:${id}`,
  kind: 'expense',
  category: 'toll',
  title: 'Peajes',
  date: '2026-12-10',
  route: '',
  amount: 1000,
  liters: null,
  paymentMethod: null,
  needsReview: false,
  tripId: 'flete-1',
  loadId: null,
  expenseId: id,
})

const idsOf = (movements: readonly Movement[]): string[] =>
  movements.map((movement) => movement.id)

const sampleMovements = (count: number) =>
  Array.from({ length: count }, (_, index) => sampleMovement(`gasto-${index + 1}`))

test('usa 4 movimientos por página en móvil y 6 en escritorio, y entrega a lo más ese cupo', () => {
  strictEqual(EXPENSE_MOVEMENTS_PAGE_SIZE, 4)
  strictEqual(EXPENSE_MOVEMENTS_DESKTOP_PAGE_SIZE, 6)
  strictEqual(expenseMovementsPageSizeOf(false), 4)
  strictEqual(expenseMovementsPageSizeOf(true), 6)

  const movements = sampleMovements(9)
  const first = expenseMovementsPageOf(movements, 0)
  const second = expenseMovementsPageOf(movements, 1)
  const third = expenseMovementsPageOf(movements, 2)

  strictEqual(first.total, 9)
  strictEqual(first.pageSize, 4)
  strictEqual(first.pageCount, 3)
  strictEqual(first.page, 0)
  deepStrictEqual(idsOf(first.items), [
    'expense:gasto-1',
    'expense:gasto-2',
    'expense:gasto-3',
    'expense:gasto-4',
  ])
  deepStrictEqual(idsOf(second.items), [
    'expense:gasto-5',
    'expense:gasto-6',
    'expense:gasto-7',
    'expense:gasto-8',
  ])
  strictEqual(second.page, 1)
  deepStrictEqual(idsOf(third.items), ['expense:gasto-9'])
  strictEqual(third.page, 2)

  const desktopFirst = expenseMovementsPageOf(movements, 0, expenseMovementsPageSizeOf(true))
  const desktopSecond = expenseMovementsPageOf(movements, 1, expenseMovementsPageSizeOf(true))
  strictEqual(desktopFirst.pageSize, 6)
  strictEqual(desktopFirst.pageCount, 2)
  deepStrictEqual(idsOf(desktopFirst.items), [
    'expense:gasto-1',
    'expense:gasto-2',
    'expense:gasto-3',
    'expense:gasto-4',
    'expense:gasto-5',
    'expense:gasto-6',
  ])
  strictEqual(desktopSecond.page, 1)
  deepStrictEqual(idsOf(desktopSecond.items), [
    'expense:gasto-7',
    'expense:gasto-8',
    'expense:gasto-9',
  ])
})

test('expenseMovementsPageOf cuenta páginas y ajusta páginas fuera de rango a la última válida', () => {
  strictEqual(expenseMovementsPageOf([], 0).pageCount, 0)
  strictEqual(expenseMovementsPageOf([], 0).page, 0)
  deepStrictEqual(expenseMovementsPageOf([], 0).items, [])
  strictEqual(expenseMovementsPageOf(sampleMovements(4), 0).pageCount, 1)
  strictEqual(expenseMovementsPageOf(sampleMovements(5), 0).pageCount, 2)

  const clamped = expenseMovementsPageOf(sampleMovements(9), 99)
  strictEqual(clamped.page, 2)
  deepStrictEqual(idsOf(clamped.items), ['expense:gasto-9'])
  strictEqual(expenseMovementsPageOf(sampleMovements(9), -2).page, 0)
  strictEqual(expenseMovementsPageOf(sampleMovements(9), 1.9).page, 1)
})

test('expenseMovementsPageOf no muta la lista recibida', () => {
  const movements = sampleMovements(5)
  const original = idsOf(movements)
  const page = expenseMovementsPageOf(movements, 1)
  deepStrictEqual(idsOf(page.items), ['expense:gasto-5'])
  deepStrictEqual(idsOf(movements), original)
})
