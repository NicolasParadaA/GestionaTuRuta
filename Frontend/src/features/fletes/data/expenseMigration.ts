import { readExpenses, writeExpenses } from './expenseStorage'
import { localStorageTripRepository } from './localStorageTripRepository'

/**
 * Migración de los gastos que la Historia 3a guardaba dentro de cada flete a la lista propia,
 * con el `tripId` de ese flete. Se ejecuta antes de leer o escribir la lista de gastos.
 */

/** La marca de que la migración de lo guardado ya corrió, y la versión de su forma. */
const migrationKey = 'mi-cuaderno-de-ruta.migracion.json'

/**
 * Versión de la migración. Va en la marca y no en su nombre para que un cambio futuro se lea como
 * «ya migré a la 2» en lugar de convivir con una segunda clave parecida.
 */
const migrationVersion = 1

/**
 * Si la migración ya está marcada como hecha.
 *
 * La marca es un JSON con su versión y no un `"1"` suelto: el archivo dice `migracion.json`, y una
 * versión dentro del documento deja agregar campos después sin reinterpretar lo que ya está. Una
 * marca ausente, ilegible o de otra versión se lee como «todavía no» —reintentar es seguro— y nunca
 * como un error que impida abrir la lista.
 */
const isMarked = (): boolean => {
  const raw = window.localStorage.getItem(migrationKey)
  if (raw === null) return false

  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return false
  }
  if (typeof parsed !== 'object' || parsed === null) return false

  return (parsed as Record<string, unknown>)['version'] === migrationVersion
}

/** Deja la marca de la migración hecha. */
const mark = (): void => {
  window.localStorage.setItem(migrationKey, JSON.stringify({ version: migrationVersion }))
}

/**
 * Migración de lo guardado (`plan.md`, «Migración de lo guardado»): los gastos que la Historia 3a
 * dejaba dentro de cada flete pasan a la lista propia, con el `tripId` de ese flete.
 *
 * Las reglas, en el orden en que están escritas:
 *
 * 1. Se leen los fletes y la lista de gastos. Nada se escribe antes de haber leído las dos cosas.
 * 2. Los gastos de cada flete se **agregan** a la lista nueva conservando su identidad. Un `id` que
 *    ya está en la lista se saltea, así que reintentar la migración no puede duplicar nada.
 * 3. Recién cuando la lista nueva quedó escrita se vacía `expenses` en cada flete: si el guardado
 *    fallara en el medio, lo peor que queda es la copia repetida, nunca el hueco.
 * 4. Se marca la migración como hecha. La marca evita volver a intentarlo en cada lectura, pero no
 *    es lo que hace segura una segunda pasada: eso lo hace el punto 2.
 * 5. Un flete escrito a mano con gastos rotos se saltea gasto por gasto. Esa tolerancia no se
 *    escribe acá: la tiene el lector de los fletes —el mismo `asAdvance`/`asExpense` que ya descarta
 *    el abono roto—, y la migración solo ve los gastos que ese lector dejó pasar.
 *
 * Nada de esto borra un flete ni toca los abonos: los fletes se reescriben con `update`, que
 * reemplaza el flete que tiene esa identidad, y del flete solo cambia `expenses`.
 *
 * La marca dice «ya corrí», no «no vuelvas a mirar»: si algún flete todavía trae gastos viejos se
 * vuelve a intentar igual. Un flete así puede aparecer después de la migración —un teléfono que
 * restaura un respaldo, una pestaña que quedó abierta con la versión anterior— y darlo por migrado
 * perdería justo los gastos que esta historia tiene que conservar.
 */
const migrate = (): void => {
  const trips = localStorageTripRepository.list()
  const pending = trips.filter((trip) => trip.expenses.length > 0)

  if (isMarked() && pending.length === 0) return

  // 1. Las dos cosas leídas antes de escribir la primera.
  const saved = readExpenses()

  if (pending.length === 0) {
    // No había nada que mover: la lista no cambia y solo queda dejar la marca.
    if (!isMarked()) mark()
    return
  }

  // 2. Se agregan conservando la identidad; el `id` que ya está se saltea.
  const known = new Set(saved.map((expense) => expense.id))
  const merged = [...saved]
  for (const trip of pending) {
    for (const expense of trip.expenses) {
      if (known.has(expense.id)) continue
      known.add(expense.id)
      merged.push({ ...expense, tripId: trip.id })
    }
  }

  // 3. La lista nueva primero; los fletes se vacían después.
  writeExpenses(merged)
  for (const trip of pending) localStorageTripRepository.update({ ...trip, expenses: [] })

  // 4. La marca, al final: mientras no esté, la próxima lectura vuelve a intentarlo.
  mark()
}

/**
 * Migra si hay algo que migrar, antes de tocar la lista. Se llama en cada lectura y en cada escritura
 * porque la marca sola no alcanza —ver `migrate`— y es barato: sin fletes con gastos viejos se va
 * sin escribir nada.
 *
 * La migración escribe, y escribir puede fallar: un almacén lleno o un navegador en modo privado
 * hacen que `setItem` lance. Eso no puede tumbar la pantalla —este adaptador promete que leer nunca
 * lanza—, así que el fallo se traga acá y se reintenta en la lectura siguiente: la lista se lee como
 * está y lo que no se pudo mover sigue en el flete, que es el orden que ya garantiza `migrate`.
 */
export const prepare = (): void => {
  try {
    migrate()
  } catch {
    // Sin marcar y sin mover: el próximo que lea lo vuelve a intentar.
  }
}
