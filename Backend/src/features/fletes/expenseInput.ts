import { z } from 'zod'
import { isDateOrEmpty } from './tripInput.js'

const TEXT_LIMIT = 120
const nullableAmount = z.number().finite().nonnegative().nullable()

export const expenseCategorySchema = z.enum(['fuel', 'toll', 'other'])

export type ExpenseCategory = z.infer<typeof expenseCategorySchema>

const expenseFields = {
  date: z.string().refine(isDateOrEmpty, { message: 'Invalid date' }),
  concept: z.string().max(TEXT_LIMIT),
  amount: nullableAmount,
  category: expenseCategorySchema,
  needsReview: z.boolean().default(false),
}

/** Un gasto de la lista completa: pertenece a un flete o es general (`tripId: null`). */
export const expenseInputSchema = z.object({
  id: z.string().min(1),
  tripId: z.string().min(1).nullable(),
  ...expenseFields,
})

/** Un gasto de un flete: el `tripId` del item se ignora y la ruta manda. */
export const tripExpenseInputSchema = z.object({
  id: z.string().min(1),
  ...expenseFields,
})

/** Entrada de `PUT /expenses`: lista a guardar y ids que la pantalla eliminó. */
export const replaceAllExpensesInputSchema = z.object({
  expenses: z.array(expenseInputSchema),
  removed: z.array(z.string().min(1)).optional(),
})

/** Entrada de `PUT /trips/:tripId/expenses`. */
export const replaceTripExpensesInputSchema = z.object({
  expenses: z.array(tripExpenseInputSchema),
})

export type ExpenseInput = z.infer<typeof expenseInputSchema>
export type TripExpenseInput = z.infer<typeof tripExpenseInputSchema>
