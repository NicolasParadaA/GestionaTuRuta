import type { Expense } from './expense'
import type { Trip } from './trip'

/**
 * Lo que el flete dejó: sus abonos menos sus gastos. Se calcula al leer y no se guarda, así no
 * puede quedar desfasado de lo que el chofer corrige en el editor.
 *
 * Solo restan los gastos que tienen este flete asociado: un gasto general no es de ningún viaje y
 * no puede restarle a ninguno. Un monto sin completar cuenta como cero, que es lo aprobado para
 * esta historia.
 */
export const balanceOf = (trip: Trip, expenses: readonly Expense[]): number => {
  const sum = (amounts: readonly (number | null)[]): number =>
    amounts.reduce<number>((total, amount) => total + (amount ?? 0), 0)

  const spent = expenses.filter((expense) => expense.tripId === trip.id)
  return sum(trip.advances.map((advance) => advance.amount)) - sum(spent.map((e) => e.amount))
}
