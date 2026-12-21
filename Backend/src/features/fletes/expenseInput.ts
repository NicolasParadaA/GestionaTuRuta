import { z } from 'zod'
import {
  EXPENSES_MAX,
  REMOVED_EXPENSES_MAX,
  TEXT_LIMIT,
  dateInputSchema,
  idInputSchema,
  nullableAmountSchema,
} from './validation.js'

export const expenseCategorySchema = z.enum(['fuel', 'toll', 'other'])

export type ExpenseCategory = z.infer<typeof expenseCategorySchema>

const expenseFields = {
  date: dateInputSchema,
  concept: z.string().max(TEXT_LIMIT),
  amount: nullableAmountSchema,
  category: expenseCategorySchema,
  needsReview: z.boolean().default(false),
}

/** Un gasto de la lista completa: pertenece a un flete o es general (`tripId: null`). */
export const expenseInputSchema = z.object({
  id: idInputSchema,
  tripId: idInputSchema.nullable(),
  ...expenseFields,
})

/** Un gasto de un flete: el `tripId` del item se ignora y la ruta manda. */
export const tripExpenseInputSchema = z.object({
  id: idInputSchema,
  ...expenseFields,
})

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
