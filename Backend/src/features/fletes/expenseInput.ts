import { z } from 'zod'
import {
  EXPENSE_CATEGORIES,
  LEGACY_EXPENSE_CATEGORY,
  type ExpenseCategory,
} from './expenseCategories.js'
import {
  EXPENSES_MAX,
  REMOVED_EXPENSES_MAX,
  TEXT_LIMIT,
  dateInputSchema,
  idInputSchema,
  nullableAmountSchema,
} from './validation.js'

// Acepta también `fuel` legado para que una fila existente pueda reenviarse sin cambios.
export const expenseCategorySchema = z.enum([
  ...EXPENSE_CATEGORIES,
  LEGACY_EXPENSE_CATEGORY,
] as const)

export type { ExpenseCategory }

const expenseFields = {
  date: dateInputSchema,
  // Detalle libre: opcional salvo para `other`, donde exige 1-120 caracteres recortados.
  concept: z.string().trim().max(TEXT_LIMIT).optional(),
  amount: nullableAmountSchema,
  category: expenseCategorySchema,
  needsReview: z.boolean().default(false),
}

function refineOtherConcept(
  input: { category: ExpenseCategory | 'fuel'; concept?: string | undefined },
  ctx: z.RefinementCtx,
): void {
  if (input.category !== 'other') return
  if (input.concept === undefined || input.concept.trim().length === 0) {
    ctx.addIssue({
      code: 'custom',
      path: ['concept'],
      message: 'Other expense requires a description',
    })
  }
}

/** Un gasto de la lista completa: siempre pertenece a un flete (`tripId` obligatorio). */
export const expenseInputSchema = z
  .object({
    id: idInputSchema,
    tripId: idInputSchema,
    ...expenseFields,
  })
  .superRefine(refineOtherConcept)

/** Un gasto de un flete: el `tripId` del item se ignora y la ruta manda. */
export const tripExpenseInputSchema = z
  .object({
    id: idInputSchema,
    ...expenseFields,
  })
  .superRefine(refineOtherConcept)

/** Entrada de `PUT /expenses`: lista a guardar y ids que la pantalla eliminó. */
export const replaceAllExpensesInputSchema = z.object({
  expenses: z.array(expenseInputSchema).max(EXPENSES_MAX),
  removed: z.array(idInputSchema).max(REMOVED_EXPENSES_MAX).optional(),
})

/** Entrada de `PUT /trips/:tripId/expenses`. */
export const replaceTripExpensesInputSchema = z.object({
  expenses: z.array(tripExpenseInputSchema).max(EXPENSES_MAX),
})

export type ExpenseInput = z.infer<typeof expenseInputSchema>
export type TripExpenseInput = z.infer<typeof tripExpenseInputSchema>
