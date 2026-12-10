import type { Expense } from '../domain/expense'

/**
 * Port of the expense storage boundary: the only shape the UI is allowed to depend on.
 *
 * Desde la Historia 3b los gastos son una sola lista —los del flete y los que no son de ningún
 * viaje— y el flete es opcional dentro del gasto (`tripId`). El puerto tiene las dos únicas
 * escrituras que las pantallas necesitan: reemplazar los gastos de un flete cuando su editor se
 * guarda (`replaceForTrip`), y reemplazar la lista entera cuando se guarda «Gastos» (`replaceAll`),
 * que es donde se anotan, se corrigen y se les asigna un flete. Borrar un gasto con confirmación
 * llega después, con sus propias reglas.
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

  /**
   * Reemplaza **toda** la lista de gastos por `expenses`, tal como llega: el flete de cada gasto es
   * el que trae (`tripId`, o `null` para el gasto general), y lo que no está en la lista deja de
   * estar guardado.
   *
   * Es la escritura de la pantalla «Gastos», que muestra y edita la lista completa: sus filas son
   * todos los gastos guardados, así que guardarlas es guardar la lista. La identidad manda igual
   * que en `replaceForTrip` —un gasto con el `id` de otro reemplaza a ese otro en la posición que
   * ya tenía, en vez de dejar dos entradas que ninguna pantalla podría distinguir—, y nada que no
   * sea un gasto se toca: este puerto no escribe fletes ni abonos.
   *
   * Escribe la lista que la pantalla tiene a la vista, y **borra solo lo que la pantalla borró**:
   * `removed` es la identidad de las filas que estaban al abrirse y ya no están. Lo demás que haya
   * en el almacén se conserva, y eso importa: leer la pantalla puede haber disparado la migración
   * de gastos heredados, que agrega filas que este formulario nunca vio. Reescribir la lista entera
   * con la copia de la pantalla las borraría —recién migradas— sin que nadie lo notara.
   */
  replaceAll(expenses: readonly Expense[], removed: readonly string[]): void
}
