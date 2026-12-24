import { Router } from 'express'
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js'
import { authenticatedUserId } from '../../auth/routes.js'
import {
  replaceAllExpensesInputSchema,
  replaceTripExpensesInputSchema,
} from './expenseInput.js'
import {
  listExpenses,
  replaceAllExpenses,
  replaceForTripExpenses,
} from './expenseRepository.js'

const INVALID_EXPENSE_BODY = { error: { message: 'Invalid expense' } }

/** Router de `/expenses`: lista y reemplaza la lista completa con merge/removidos. */
export function createExpenseRouter(database: PostgresJsDatabase): Router {
  const router = Router()

  router.get('/', async (_req, res) => {
    res.status(200).json(await listExpenses(database, authenticatedUserId(res)))
  })

  router.put('/', async (req, res) => {
    const parsed = replaceAllExpensesInputSchema.safeParse(req.body)

    if (!parsed.success) {
      res.status(400).json(INVALID_EXPENSE_BODY)
      return
    }

    const expenses = await replaceAllExpenses(
      database,
      authenticatedUserId(res),
      parsed.data.expenses,
      parsed.data.removed ?? [],
    )
    res.status(200).json(expenses)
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

    const expenses = await replaceForTripExpenses(
      database,
      authenticatedUserId(res),
      req.params.tripId,
      parsed.data.expenses,
    )
    res.status(200).json(expenses)
  })

  return router
}
