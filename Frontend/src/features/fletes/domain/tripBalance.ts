import { isContentfulAdvance } from './advance'
import { isContentfulExpense, isExpenseCategory, type Expense } from './expense'
import { fuelLoadsForCalculationsOf } from './fuelLoad'
import type { Trip } from './trip'

/**
 * Lo que el flete dejó: sus abonos menos sus gastos reales (cargas de combustible y gastos no
 * combustibles del flete). Se calcula al leer y no se guarda, así no puede quedar desfasado de lo
 * que el chofer corrige en el editor.
 *
 * Solo restan los registros que tienen este flete asociado. Por defecto las cargas de crédito
 * (Shell/Copec) quedan excluidas de los cálculos (S6). Un monto sin completar cuenta como cero,
 * y un gasto legado de categoría `fuel` se ignora para no duplicar la carga de combustible.
 */
export const balanceOf = (trip: Trip, expenses: readonly Expense[]): number => {
  const sum = (amounts: readonly (number | null)[]): number =>
    amounts.reduce<number>((total, amount) => total + (amount ?? 0), 0)

  const fuel = sum(fuelLoadsForCalculationsOf(trip.fuelLoads).map((load) => load.amount))
  const spent = expenses.filter(
    (expense) =>
      expense.tripId === trip.id &&
      isContentfulExpense(expense) &&
      isExpenseCategory(expense.category),
  )
  const advances = sum(
    trip.advances
      .filter(isContentfulAdvance)
      .map((advance) => advance.amount),
  )
  return advances - fuel - sum(spent.map((expense) => expense.amount))
}
