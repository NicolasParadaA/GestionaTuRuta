/**
 * Categoría con la que se agrupa un gasto en «Mis gastos» y en el resumen mensual.
 *
 * `fuel` es combustible, `toll` peajes y `other` otros gastos. Los gastos anteriores a esta
 * clasificación se leen como `other`, que es el mismo default de un gasto nuevo.
 */
export type ExpenseCategory = 'fuel' | 'toll' | 'other'

/** Las categorías en el orden en que se ofrecen y filtran. */
export const expenseCategories: readonly ExpenseCategory[] = ['fuel', 'toll', 'other']

/** Categoría de un gasto que no trae una válida: los legados y los nuevos arrancan en `other`. */
export const defaultExpenseCategory: ExpenseCategory = 'other'

/** Lee una categoría guardada o escrita a mano: solo los tres valores conocidos cuentan. */
export function normalizeExpenseCategory(value: unknown): ExpenseCategory {
  return value === 'fuel' || value === 'toll' || value === 'other' ? value : defaultExpenseCategory
}

/**
 * A expense («gasto»): money the driver spent on a run —tolls, food, a parking fee— with the
 * detail of what it was for.
 *
 * Desde la Historia 3b el gasto ya no vive dentro del flete: los gastos son una sola lista y el
 * flete es opcional. `tripId` es la identidad del viaje al que pertenece el gasto, o `null` cuando
 * no es de ninguno —«Gastos generales»—. Se guarda la identidad y no una copia del flete porque el
 * flete se corrige: su fecha u origen cambiarían en un lado y no en el otro.
 *
 * Los tres datos toleran el vacío como los del flete y los del abono: `date` y `concept` guardan
 * `''` y no `undefined`, para que el JSON de `localStorage` no pierda la clave, y `amount` es
 * `number | null` —`''` es «no lo completé» y `0` sería un gasto de cero pesos—.
 */
export type Expense = {
  /** Stable identity, generated once when the expense is noted; it is what corrección y borrado buscan. */
  id: string
  /**
   * La identidad del flete al que pertenece el gasto, o `null` cuando no pertenece a ninguno.
   *
   * Es la única referencia entre las dos listas: el editor del flete filtra por este campo y la
   * pantalla «Gastos» los muestra todos. Un gasto migrado desde el flete que lo tenía adentro
   * llega con la identidad de ese flete (Historia 3b, «Migración de lo guardado»).
   */
  tripId: string | null
  /** `YYYY-MM-DD`, exactly as the native date input reports it; `''` while unknown. */
  date: string
  /** What the money went to, in the driver's words: «Peaje», «Estacionamiento». */
  concept: string
  /** Pesos gastados, or `null` while the amount has not been written down. */
  amount: number | null
  /** Categoría del gasto; los legados sin una válida se leen como `other`. */
  category: ExpenseCategory
  /** Marcado para revisar después («Por revisar»); los legados se leen como `false`. */
  needsReview: boolean
}

/**
 * Si el gasto tiene algo escrito; una fila entera vacía se descarta al guardar.
 *
 * Se miran solo fecha, concepto y monto: elegir una categoría o marcar «Por revisar» no convierte
 * una fila vacía en un gasto guardado.
 */
export const isContentfulExpense = (
  expense: Pick<Expense, 'date' | 'concept' | 'amount'>,
): boolean => expense.date !== '' || expense.concept !== '' || expense.amount !== null
