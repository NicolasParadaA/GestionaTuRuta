import type { ExpenseCategory } from './expense'

/** Los chips de «Mis gastos»: todos o una categoría. */
export type ExpenseCategoryFilter = 'all' | ExpenseCategory

/** Los filtros en el orden en que se muestran los chips. */
export const expenseCategoryFilters: readonly ExpenseCategoryFilter[] = [
  'all',
  'fuel',
  'toll',
  'other',
]

export const expenseCategoryLabels: Record<ExpenseCategory, string> = {
  fuel: 'Combustible',
  toll: 'Peajes',
  other: 'Pensión y otros',
}

export const expenseCategoryFilterLabels: Record<ExpenseCategoryFilter, string> = {
  all: 'Todos',
  fuel: 'Combustible',
  toll: 'Peajes',
  other: 'Pensión y otros',
}

/** Si un gasto o movimiento de `category` pasa el chip `filter`. */
export function matchesExpenseCategoryFilter(
  category: ExpenseCategory,
  filter: ExpenseCategoryFilter,
): boolean {
  return filter === 'all' || category === filter
}
