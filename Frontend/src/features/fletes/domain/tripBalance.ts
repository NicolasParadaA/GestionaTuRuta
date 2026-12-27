import type { Expense } from './expense'
import type { Trip } from './trip'

/**
 * Lo que el flete dejó: sus abonos menos sus gastos reales (cargas de combustible y gastos no
 * combustibles del flete). Se calcula al leer y no se guarda, así no puede quedar desfasado de lo
 * que el chofer corrige en el editor.
 *
 * Solo restan los registros que tienen este flete asociado. Un monto sin completar cuenta como cero,
 * y un gasto legado de categoría `fuel` se ignora para no duplicar la carga de combustible.
 */
export const balanceOf = (trip: Trip, expenses: readonly Expense[]): number => {
  const sum = (amounts: readonly (number | null)[]): number =>
    amounts.reduce<number>((total, amount) => total + (amount ?? 0), 0)

  const fuel = sum(trip.fuelLoads.map((load) => load.amount))
  const spent = expenses.filter(
    (expense) =>
      expense.tripId === trip.id && (expense.category === 'toll' || expense.category === 'other'),
  )
  const advances = sum(trip.advances.map((advance) => advance.amount))
  return advances - fuel - sum(spent.map((expense) => expense.amount))
}
