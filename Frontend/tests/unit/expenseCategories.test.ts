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

test('expenseCategoryFilters ofrece todos y las categorías vigentes en su orden', () => {
  deepStrictEqual(expenseCategoryFilters, ['all', 'toll', 'other'])
  deepStrictEqual(expenseCategories, ['toll', 'other'])
})

test('las etiquetas de categorías y chips ya no ofrecen Combustible', () => {
  deepStrictEqual(expenseCategoryLabels, {
    toll: 'Peajes',
    other: 'Otros',
  })
  deepStrictEqual(expenseCategoryFilterLabels, {
    all: 'Todos',
    toll: 'Peajes',
    other: 'Otros',
  })
})

test('matchesExpenseCategoryFilter deja pasar cualquier categoría con el chip all', () => {
  strictEqual(matchesExpenseCategoryFilter('toll', 'all'), true)
  strictEqual(matchesExpenseCategoryFilter('other', 'all'), true)
})

test('matchesExpenseCategoryFilter solo acepta la categoría del chip elegido', () => {
  strictEqual(matchesExpenseCategoryFilter('toll', 'toll'), true)
  strictEqual(matchesExpenseCategoryFilter('other', 'toll'), false)

  strictEqual(matchesExpenseCategoryFilter('other', 'other'), true)
  strictEqual(matchesExpenseCategoryFilter('toll', 'other'), false)
})

test('normalizeExpenseCategory conserva fuel legado y lee valores inválidos como other', () => {
  strictEqual(normalizeExpenseCategory('fuel'), 'fuel')
  strictEqual(normalizeExpenseCategory('toll'), 'toll')
  strictEqual(normalizeExpenseCategory('other'), 'other')
  strictEqual(normalizeExpenseCategory('transporte'), 'other')
  strictEqual(normalizeExpenseCategory(''), 'other')
  strictEqual(normalizeExpenseCategory(null), 'other')
  strictEqual(normalizeExpenseCategory(undefined), 'other')
  strictEqual(normalizeExpenseCategory(3), 'other')
})
