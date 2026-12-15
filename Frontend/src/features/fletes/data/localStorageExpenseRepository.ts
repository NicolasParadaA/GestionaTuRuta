import type { Expense } from '../domain/expense'
import type { ExpenseRepository } from './expenseRepository'
import { prepare } from './expenseMigration'
import { readExpenses, writeExpenses } from './expenseStorage'

/**
 * Adapter that keeps the expenses in this browser (`localStorage`), behind the `ExpenseRepository`
 * port. La lectura y la escritura viven en `expenseStorage`, y la migración de lo guardado por la
 * Historia 3a en `expenseMigration`; acá solo quedan las operaciones del puerto.
 */

export const localStorageExpenseRepository: ExpenseRepository = {
  list: () => {
    prepare()
    return readExpenses()
  },
  replaceForTrip: (tripId, expenses) => {
    prepare()

    // La identidad manda: un gasto con el `id` de otro reemplaza a ese otro, en la posición que ya
    // tenía, en vez de dejar dos entradas que ninguna pantalla podría distinguir.
    const byId = new Map<string, Expense>()
    for (const expense of readExpenses()) {
      if (expense.tripId !== tripId) byId.set(expense.id, expense)
    }
    for (const expense of expenses) byId.set(expense.id, { ...expense, tripId })

    writeExpenses([...byId.values()])
  },
  replaceAll: (expenses, removed) => {
    prepare()

    // Se parte de lo guardado —que puede tener filas que la pantalla no vio, recién migradas—, se
    // quitan las que la pantalla borró y se aplican las que tiene a la vista, por identidad.
    const removedIds = new Set(removed)
    const byId = new Map<string, Expense>()
    for (const expense of readExpenses()) {
      if (!removedIds.has(expense.id)) byId.set(expense.id, expense)
    }
    for (const expense of expenses) byId.set(expense.id, { ...expense })

    writeExpenses([...byId.values()])
  },
}
