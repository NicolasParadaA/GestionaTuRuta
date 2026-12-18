import { deepStrictEqual, strictEqual } from 'node:assert'
import { test } from 'node:test'
import {
  expenseCategories,
  normalizeExpenseCategory,
} from '../../src/features/fletes/domain/expense'
import {
  expenseCategoryFilterLabels,
  expenseCategoryFilters,
  expenseCategoryLabels,
  matchesExpenseCategoryFilter,
} from '../../src/features/fletes/domain/expenseCategories'

test('expenseCategoryFilters ofrece todos y las categorías en su orden', () => {
  deepStrictEqual(expenseCategoryFilters, ['all', 'fuel', 'toll', 'other'])
  deepStrictEqual(expenseCategories, ['fuel', 'toll', 'other'])
})

test('las etiquetas de categorías y chips son las aprobadas', () => {
  deepStrictEqual(expenseCategoryLabels, {
    fuel: 'Combustible',
    toll: 'Peajes',
    other: 'Otros',
  })
  deepStrictEqual(expenseCategoryFilterLabels, {
    all: 'Todos',
    fuel: 'Combustible',
    toll: 'Peajes',
    other: 'Otros',
  })
})

test('matchesExpenseCategoryFilter deja pasar cualquier categoría con el chip all', () => {
  strictEqual(matchesExpenseCategoryFilter('fuel', 'all'), true)
  strictEqual(matchesExpenseCategoryFilter('toll', 'all'), true)
  strictEqual(matchesExpenseCategoryFilter('other', 'all'), true)
})

test('matchesExpenseCategoryFilter solo acepta la categoría del chip elegido', () => {
  strictEqual(matchesExpenseCategoryFilter('fuel', 'fuel'), true)
  strictEqual(matchesExpenseCategoryFilter('toll', 'fuel'), false)
  strictEqual(matchesExpenseCategoryFilter('other', 'fuel'), false)

  strictEqual(matchesExpenseCategoryFilter('toll', 'toll'), true)
  strictEqual(matchesExpenseCategoryFilter('fuel', 'toll'), false)
  strictEqual(matchesExpenseCategoryFilter('other', 'toll'), false)

  strictEqual(matchesExpenseCategoryFilter('other', 'other'), true)
  strictEqual(matchesExpenseCategoryFilter('fuel', 'other'), false)
  strictEqual(matchesExpenseCategoryFilter('toll', 'other'), false)
})

test('normalizeExpenseCategory lee las categorías legadas o inválidas como other', () => {
  strictEqual(normalizeExpenseCategory('fuel'), 'fuel')
  strictEqual(normalizeExpenseCategory('toll'), 'toll')
  strictEqual(normalizeExpenseCategory('other'), 'other')
  strictEqual(normalizeExpenseCategory('transporte'), 'other')
  strictEqual(normalizeExpenseCategory(''), 'other')
  strictEqual(normalizeExpenseCategory(null), 'other')
  strictEqual(normalizeExpenseCategory(undefined), 'other')
  strictEqual(normalizeExpenseCategory(3), 'other')
})
