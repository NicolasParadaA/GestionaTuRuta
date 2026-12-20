import { Router } from 'express'
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js'
import {
  replaceAllExpensesInputSchema,
  replaceTripExpensesInputSchema,
} from './expenseInput.js'
import {
  ExpenseTripConflictError,
  listExpenses,
  replaceAllExpenses,
  replaceForTripExpenses,
} from './expenseRepository.js'
import { TripFinishedError } from './tripRepository.js'

const INVALID_EXPENSE_BODY = { error: { message: 'Invalid expense' } }
const EXPENSE_TRIP_CONFLICT_BODY = { error: { message: 'Expense id belongs to another trip' } }
const TRIP_FINISHED_BODY = { error: { message: 'Trip is finished' } }

/** Router de `/expenses`: lista y reemplaza la lista completa con merge/removidos. */
export function createExpenseRouter(database: PostgresJsDatabase): Router {
  const router = Router()

  router.get('/', async (_req, res) => {
    res.status(200).json(await listExpenses(database))
  })

  router.put('/', async (req, res) => {
    const parsed = replaceAllExpensesInputSchema.safeParse(req.body)

    if (!parsed.success) {
      res.status(400).json(INVALID_EXPENSE_BODY)
      return
    }

    try {
      res
        .status(200)
        .json(await replaceAllExpenses(database, parsed.data.expenses, parsed.data.removed ?? []))
    } catch (error) {
      if (error instanceof TripFinishedError) {
        res.status(409).json(TRIP_FINISHED_BODY)
        return
      }
      throw error
    }
  })

  return router
}

/** Router de `/trips/:tripId/expenses`: reemplaza solo los gastos de ese flete. */
export function createTripExpenseRouter(database: PostgresJsDatabase): Router {
  const router = Router()

  router.put('/:tripId/expenses', async (req, res) => {
    const parsed = replaceTripExpensesInputSchema.safeParse(req.body)

    if (!parsed.success) {
      res.status(400).json(INVALID_EXPENSE_BODY)
      return
    }

    try {
      res
        .status(200)
        .json(await replaceForTripExpenses(database, req.params.tripId, parsed.data.expenses))
    } catch (error) {
      if (error instanceof TripFinishedError) {
        res.status(409).json(TRIP_FINISHED_BODY)
        return
      }
      if (error instanceof ExpenseTripConflictError) {
        res.status(409).json(EXPENSE_TRIP_CONFLICT_BODY)
        return
      }
      throw error
    }
  })

  return router
}
