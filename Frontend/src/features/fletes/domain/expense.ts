/**
 * Categoría con la que se agrupa un gasto en «Mis gastos» y en el resumen mensual.
 *
 * El catálogo estático vigente es `toll` (peajes), `parts` (repuestos), `food` (alimentación) y
 * `other` (otros). Desde S8 el combustible vive solo en las cargas (`fuelLoads`); `fuel` se
 * conserva como marca legada para que los totales no lo sumen otra vez junto a la carga migrada.
 */
export type ExpenseCategory = 'toll' | 'parts' | 'food' | 'other'
export type LegacyExpenseCategory = 'fuel'
export type ExpenseCategoryValue = ExpenseCategory | LegacyExpenseCategory

/** Las categorías en el orden en que se ofrecen y filtran. */
export const expenseCategories: readonly ExpenseCategory[] = ['toll', 'parts', 'food', 'other']

/** Categoría de un gasto que no trae una válida: los legados y los nuevos arrancan en `other`. */
export const defaultExpenseCategory: ExpenseCategory = 'other'

/** Si el valor es una categoría vigente del catálogo estático (excluye `fuel` legado). */
export function isExpenseCategory(value: unknown): value is ExpenseCategory {
  return typeof value === 'string' && (expenseCategories as readonly string[]).includes(value)
}

/** Lee una categoría guardada o escrita a mano; conserva `fuel` legado para no duplicar cargas. */
export function normalizeExpenseCategory(value: unknown): ExpenseCategoryValue {
  return value === 'fuel' || isExpenseCategory(value) ? value : defaultExpenseCategory
}

/**
 * A expense («gasto»): money the driver spent on a run —tolls, parts, food, a parking fee— with
 * its category and, for legacy records, the old free-text detail.
 *
 * Desde la Historia 3b el gasto ya no vive dentro del flete: los gastos son una sola lista. Desde
 * S8 todo gasto pertenece a un flete: `tripId` es la identidad obligatoria del viaje al que
 * pertenece. Se guarda la identidad y no una copia del flete porque el flete se corrige: su fecha
 * u origen cambiarían en un lado y no en el otro.
 *
 * Los datos toleran el vacío como los del flete y los del abono: `date` y `concept` guardan `''`
 * y no `undefined`, para que el JSON de la API no pierda la clave, y `amount` es `number | null`
 * —`''` es «no lo completé» y `0` sería un gasto de cero pesos—. `concept` se conserva solo como
 * texto legado: la UI ya no lo edita y las pantallas muestran la categoría.
 */
export type Expense = {
  /** Stable identity, generated once when the expense is noted; it is what corrección y borrado buscan. */
  id: string
  /**
   * La identidad del flete al que pertenece el gasto.
   *
   * Es la única referencia entre las dos listas: el editor del flete filtra por este campo y la
   * pantalla «Gastos» los muestra todos. Los gastos generales (`null`) ya no se admiten.
   */
  tripId: string
  /** `YYYY-MM-DD`, exactly as the native date input reports it; `''` while unknown. */
  date: string
  /** Texto libre legado que se conserva para no destruir datos; la UI no lo edita ni lo muestra. */
  concept: string
  /** Pesos gastados, or `null` while the amount has not been written down. */
  amount: number | null
  /** Categoría del gasto; `fuel` solo puede venir de un registro legado y no suma en totales. */
  category: ExpenseCategoryValue
  /** Marcado para revisar después («Por revisar»); los legados se leen como `false`. */
  needsReview: boolean
}

/**
 * Si el gasto tiene algo escrito; una fila entera vacía se descarta al guardar.
 *
 * Se miran fecha, detalle legado, monto y una categoría distinta de la por defecto: marcar «Por
 * revisar» no convierte una fila vacía en un gasto guardado. El detalle legado mantiene con
 * contenido a un gasto viejo aunque ya no se muestre ni se edite; elegir una categoría nueva
 * distinta de `other` también cuenta, porque reemplaza al antiguo concepto escrito.
 */
export const isContentfulExpense = (
  expense: Pick<Expense, 'date' | 'concept' | 'amount' | 'category'>,
): boolean =>
  expense.date !== '' ||
  expense.concept !== '' ||
  expense.amount !== null ||
  expense.category !== defaultExpenseCategory
