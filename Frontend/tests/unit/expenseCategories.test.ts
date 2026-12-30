import { deepStrictEqual, strictEqual } from 'node:assert'
import { test } from 'node:test'
import {
  expenseCategories,
  isExpenseCategory,
  normalizeExpenseCategory,
} from '../../src/features/fletes/domain/expense'
import {
  expenseCategoryFilterLabels,
  expenseCategoryFilters,
  expenseCategoryLabels,
  matchesExpenseCategoryFilter,
} from '../../src/features/fletes/domain/expenseCategories'

test('expenseCategoryFilters ofrece todos y las categorías vigentes en su orden con Pasajes entre Alimentación y Otros', () => {
  deepStrictEqual(expenseCategoryFilters, ['all', 'toll', 'parts', 'food', 'fares', 'other'])
  deepStrictEqual(expenseCategories, ['toll', 'parts', 'food', 'fares', 'other'])
})

test('las etiquetas de categorías y chips usan el catálogo estático es-CL', () => {
  deepStrictEqual(expenseCategoryLabels, {
    toll: 'Peajes',
    parts: 'Repuestos',
    food: 'Alimentación',
    fares: 'Pasajes',
    other: 'Otros',
  })
  deepStrictEqual(expenseCategoryFilterLabels, {
    all: 'Todos',
    toll: 'Peajes',
    parts: 'Repuestos',
    food: 'Alimentación',
    fares: 'Pasajes',
    other: 'Otros',
  })
})

test('matchesExpenseCategoryFilter deja pasar cualquier categoría con el chip all', () => {
  for (const category of expenseCategories) {
    strictEqual(matchesExpenseCategoryFilter(category, 'all'), true)
  }
})

test('matchesExpenseCategoryFilter solo acepta la categoría del chip elegido', () => {
  strictEqual(matchesExpenseCategoryFilter('toll', 'toll'), true)
  strictEqual(matchesExpenseCategoryFilter('parts', 'toll'), false)
  strictEqual(matchesExpenseCategoryFilter('food', 'food'), true)
  strictEqual(matchesExpenseCategoryFilter('other', 'food'), false)
  strictEqual(matchesExpenseCategoryFilter('parts', 'parts'), true)
  strictEqual(matchesExpenseCategoryFilter('toll', 'parts'), false)
  strictEqual(matchesExpenseCategoryFilter('other', 'other'), true)
  strictEqual(matchesExpenseCategoryFilter('toll', 'other'), false)
  strictEqual(matchesExpenseCategoryFilter('fares', 'fares'), true)
  strictEqual(matchesExpenseCategoryFilter('food', 'fares'), false)
})

test('isExpenseCategory reconoce solo el catálogo vigente', () => {
  for (const category of expenseCategories) {
    strictEqual(isExpenseCategory(category), true)
  }
  for (const value of ['fuel', 'Combustible', 'peaje', '', null, undefined, 3]) {
    strictEqual(isExpenseCategory(value), false)
  }
})

test('normalizeExpenseCategory conserva fuel legado y lee valores inválidos como other', () => {
  strictEqual(normalizeExpenseCategory('fuel'), 'fuel')
  strictEqual(normalizeExpenseCategory('toll'), 'toll')
  strictEqual(normalizeExpenseCategory('parts'), 'parts')
  strictEqual(normalizeExpenseCategory('food'), 'food')
  strictEqual(normalizeExpenseCategory('fares'), 'fares')
  strictEqual(normalizeExpenseCategory('other'), 'other')
  strictEqual(normalizeExpenseCategory('transporte'), 'other')
  strictEqual(normalizeExpenseCategory(''), 'other')
  strictEqual(normalizeExpenseCategory(null), 'other')
  strictEqual(normalizeExpenseCategory(undefined), 'other')
  strictEqual(normalizeExpenseCategory(3), 'other')
})
