/**
 * Static catalog of expense categories accepted by the API.
 *
 * `toll` (peajes), `parts` (repuestos), `food` (alimentación), `fares` (pasajes) and `other`
 * (otros) are the selectable categories in the UI. `fuel` is a legacy marker accepted on
 * input so an existing row can be resubmitted unchanged; unknown stored values fall back to
 * `other` so legacy data stays readable without losing the preserved `concept` text.
 */
export const EXPENSE_CATEGORIES = ['toll', 'parts', 'food', 'fares', 'other'] as const

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number]

export const LEGACY_EXPENSE_CATEGORY = 'fuel'
export type LegacyExpenseCategory = typeof LEGACY_EXPENSE_CATEGORY
export type ExpenseCategoryValue = ExpenseCategory | LegacyExpenseCategory

export const DEFAULT_EXPENSE_CATEGORY: ExpenseCategory = 'other'

export function isExpenseCategory(value: unknown): value is ExpenseCategory {
  return (
    typeof value === 'string' &&
    (EXPENSE_CATEGORIES as readonly string[]).includes(value)
  )
}
