import type { Expense } from '../domain/expense'

/**
 * Port of the expense storage boundary: the only shape the UI is allowed to depend on.
 *
 * Desde la Historia 3b los gastos son una sola lista —los del flete y los que no son de ningún
 * viaje— y el flete es opcional dentro del gasto (`tripId`). Esta historia solo necesita leer esa
 * lista, para la pantalla «Gastos», y reemplazar los gastos de un flete cuando su editor se guarda;
 * anotar, corregir y borrar un gasto general llegan después, con sus propias reglas.
 *
 * Hoy el adaptador es `localStorageExpenseRepository`; un backend Express reemplaza ese archivo sin
 * tocar una sola pantalla, y por eso el puerto no habla de claves, JSON ni `localStorage`.
 */
export interface ExpenseRepository {
  /**
   * Todos los gastos guardados, del flete que sean. Nunca lanza: un almacén ausente o ilegible es
   * una lista vacía, y las entradas que no tienen forma de gasto se descartan de a una.
   *
   * El orden es el del guardado, no el de la pantalla: ordenar por fecha es una regla de la lectura
   * y la decide la pantalla, igual que en «Mis fletes».
   */
  list(): readonly Expense[]

  /**
   * Reemplaza los gastos del flete `tripId` por `expenses`, y deja los demás gastos como estaban.
   *
   * Es una sola operación y no «borrar los del flete» más «agregar los nuevos»: así no existe el
   * estado intermedio en el que los gastos de ese viaje ya no están y los recién escritos todavía
   * no están. El adaptador escribe la identidad del flete en cada gasto, para que quien llama no
   * pueda dejar un gasto apuntando a otro viaje; los gastos de los demás fletes y los que no son
   * de ningún flete no se tocan.
   *
   * Un gasto que ya estaba en la lista con el mismo `id` se reemplaza, no se duplica: la identidad
   * manda, igual que en la migración.
   */
  replaceForTrip(tripId: string, expenses: readonly Expense[]): void
}
