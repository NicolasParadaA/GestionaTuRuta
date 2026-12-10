import type { Expense } from '../domain/expense'
import type { ExpenseRepository } from './expenseRepository'
import { localStorageTripRepository } from './localStorageTripRepository'

/**
 * Adapter that keeps the expenses in this browser (`localStorage`), behind the `ExpenseRepository`
 * port, and the only place where lo guardado por la Historia 3a se convierte en la lista nueva.
 *
 * Un almacén de navegador no es un esquema: puede no tener nada, tener lo que escribió una versión
 * anterior o algo que una persona editó a mano. Leer nunca lanza —sin clave, con JSON inválido o
 * con algo que no es una lista, la respuesta es una lista vacía— y las entradas que no tienen forma
 * de gasto se descartan de a una, igual que los fletes y los abonos.
 */

/** Clave propia de los gastos, con el mismo prefijo y la misma versión que la de los fletes. */
const storageKey = 'mi-cuaderno-de-ruta.gastos.v1'

/** La marca de que la migración de lo guardado ya corrió, y la versión de su forma. */
const migrationKey = 'mi-cuaderno-de-ruta.migracion.json'

/**
 * Versión de la migración. Va en la marca y no en su nombre para que un cambio futuro se lea como
 * «ya migré a la 2» en lugar de convivir con una segunda clave parecida.
 */
const migrationVersion = 1
/** Text of a stored field: anything that is not a string is read as «no lo completé». */
const readText = (record: Record<string, unknown>, field: string): string => {
  const value = record[field]
  return typeof value === 'string' ? value : ''
}

/**
 * El flete de un gasto guardado: la identidad, o `null` cuando el gasto no es de ningún viaje.
 *
 * Se lee con la misma tolerancia que los datos de texto: un `tripId` que no es un texto —o que no
 * está, como en el gasto que se guarda por primera vez— se lee como «no es de ningún flete» en vez
 * de romper la lista entera. El texto vacío también es «ninguno»: el dominio usa `null` y un `''`
 * guardado a mano apuntaría a un flete cuya identidad es el vacío, que no existe.
 */
const readTripId = (record: Record<string, unknown>): string | null => {
  const value = record['tripId']
  return typeof value === 'string' && value !== '' ? value : null
}

/** One stored expense as an `Expense`, or `null` when it cannot be one (no identity, not an object). */
const asExpense = (value: unknown): Expense | null => {
  if (typeof value !== 'object' || value === null) return null

  const record = value as Record<string, unknown>
  const id = record['id']
  if (typeof id !== 'string') return null

  const amount = record['amount']

  return {
    id,
    tripId: readTripId(record),
    date: readText(record, 'date'),
    concept: readText(record, 'concept'),
    amount: typeof amount === 'number' && Number.isFinite(amount) ? amount : null,
  }
}

/** La lista guardada tal como está, sin migrar nada: la migración también lee por acá. */
const readAll = (): Expense[] => {
  const raw = window.localStorage.getItem(storageKey)
  if (raw === null) return []

  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return []
  }
  if (!Array.isArray(parsed)) return []

  const expenses: Expense[] = []
  for (const entry of parsed) {
    const expense = asExpense(entry)
    if (expense !== null) expenses.push(expense)
  }
  return expenses
}

/** Reemplaza la lista guardada por `expenses`, tal como llega. */
const writeAll = (expenses: readonly Expense[]): void => {
  window.localStorage.setItem(storageKey, JSON.stringify(expenses))
}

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
  const saved = readAll()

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
  writeAll(merged)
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
const prepare = (): void => {
  try {
    migrate()
  } catch {
    // Sin marcar y sin mover: el próximo que lea lo vuelve a intentar.
  }
}

export const localStorageExpenseRepository: ExpenseRepository = {
  list: () => {
    prepare()
    return readAll()
  },
  replaceForTrip: (tripId, expenses) => {
    prepare()

    // La identidad manda: un gasto con el `id` de otro reemplaza a ese otro, en la posición que ya
    // tenía, en vez de dejar dos entradas que ninguna pantalla podría distinguir.
    const byId = new Map<string, Expense>()
    for (const expense of readAll()) {
      if (expense.tripId !== tripId) byId.set(expense.id, expense)
    }
    for (const expense of expenses) byId.set(expense.id, { ...expense, tripId })

    writeAll([...byId.values()])
  },
  replaceAll: (expenses, removed) => {
    prepare()

    // Se parte de lo guardado —que puede tener filas que la pantalla no vio, recién migradas—, se
    // quitan las que la pantalla borró y se aplican las que tiene a la vista, por identidad.
    const removedIds = new Set(removed)
    const byId = new Map<string, Expense>()
    for (const expense of readAll()) {
      if (!removedIds.has(expense.id)) byId.set(expense.id, expense)
    }
    for (const expense of expenses) byId.set(expense.id, { ...expense })

    writeAll([...byId.values()])
  },
}
