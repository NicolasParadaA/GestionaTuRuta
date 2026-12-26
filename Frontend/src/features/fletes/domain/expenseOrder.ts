import { effectiveDateOf, normalizeDate } from '../../../shared/lib/date'
import type { Expense } from './expense'
import type { Trip } from './trip'

/**
 * La fecha del flete al que el gasto apunta, normalizada a `YYYY-MM-DD`, o `''` cuando no apunta a
 * ninguno —o cuando ese flete ya no está—. Es la fecha que el gasto sigue mientras no tenga una
 * propia, igual que en el editor del flete.
 */
export const tripDateOf = (expense: Expense, trips: readonly Trip[]): string => {
  const trip = trips.find((candidate) => candidate.id === expense.tripId)
  return trip === undefined ? '' : normalizeDate(trip.date)
}

/**
 * La fecha con la que el gasto se lee: la suya, o la de su flete si no la completó. `''` es «no
 * tiene fecha de ninguna de las dos formas», y es lo único que lo manda a «Fecha por completar».
 *
 * Acepta fechas guardadas en `YYYY-MM-DD` o en la forma legada `DD-MM-YYYY` y devuelve siempre
 * `YYYY-MM-DD`. Lo resuelto no se guarda: se guarda `''`, para que el gasto siga mostrando la
 * fecha correcta si mañana cambia la del viaje.
 */
export const expenseEffectiveDateOf = (expense: Expense, trips: readonly Trip[]): string =>
  effectiveDateOf(expense.date, tripDateOf(expense, trips))

/**
 * De la fecha efectiva más reciente a la más antigua, y al final los gastos sin fecha, que conservan
 * entre ellos el orden en que se guardaron (`sort` es estable).
 *
 * La comparación es de texto sobre `YYYY-MM-DD` normalizado, que ordena igual que el calendario sin
 * pasar por `Date`: no hay zona horaria que pueda correr el día.
 */
export function sortExpensesNewestFirst(
  expenses: readonly Expense[],
  trips: readonly Trip[],
): Expense[] {
  const dated: { expense: Expense; date: string }[] = []
  const undated: Expense[] = []

  for (const expense of expenses) {
    const date = expenseEffectiveDateOf(expense, trips)
    if (date === '') undated.push(expense)
    else dated.push({ expense, date })
  }

  dated.sort((left, right) => {
    if (left.date === right.date) return 0
    return left.date < right.date ? 1 : -1
  })

  return [...dated.map((entry) => entry.expense), ...undated]
}

/**
 * Posición del primer gasto sin fecha efectiva en la lista ya ordenada, o el final si todos la
 * tienen.
 */
export const undatedStartOf = (expenses: readonly Expense[], trips: readonly Trip[]): number => {
  const index = expenses.findIndex((expense) => expenseEffectiveDateOf(expense, trips) === '')
  return index === -1 ? expenses.length : index
}
