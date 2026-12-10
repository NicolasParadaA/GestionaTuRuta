/**
 * A trip expense («gasto del flete»): money the driver spent on one run —tolls, food, a parking
 * fee— with the detail of what it was for.
 *
 * Igual que el abono, el gasto vive dentro del flete: es de ese viaje y de ningún otro. Los gastos
 * que no corresponden a un viaje son la otra mitad de esta historia y todavía no existen.
 *
 * Los tres datos toleran el vacío como los del flete y los del abono: `date` y `concept` guardan
 * `''` y no `undefined`, para que el JSON de `localStorage` no pierda la clave, y `amount` es
 * `number | null` —`''` es «no lo completé» y `0` sería un gasto de cero pesos—.
 */
export type Expense = {
  /** Stable identity, generated once when the expense is noted; it is what corrección y borrado buscan. */
  id: string
  /** `YYYY-MM-DD`, exactly as the native date input reports it; `''` while unknown. */
  date: string
  /** What the money went to, in the driver's words: «Peaje», «Pensión». */
  concept: string
  /** Pesos gastados, or `null` while the amount has not been written down. */
  amount: number | null
}
