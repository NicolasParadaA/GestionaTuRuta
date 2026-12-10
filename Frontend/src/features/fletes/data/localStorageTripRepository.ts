import type { Advance } from '../domain/advance'
import type { Expense } from '../domain/expense'
import type { Trip } from '../domain/trip'
import type { TripRepository } from './tripRepository'

/**
 * Adapter that keeps the trips in this browser (`localStorage`), behind the `TripRepository`
 * port. It is the only file in `Frontend/` allowed to touch `localStorage`.
 *
 * A browser store is not a schema: it can hold nothing at all, something a previous version
 * wrote, or a value a person edited by hand. Reading never throws — no key, invalid JSON or a
 * payload that is not an array all yield an empty list, and single entries that are not trip
 * shaped are dropped rather than breaking the whole list. Writing reads first, so the trips
 * already saved are never lost.
 *
 * Desde la Historia 3b los gastos ya no viven en el flete: este archivo solo conserva la clave
 * heredada `expenses` para que la migración pueda leerla, y `localStorageExpenseRepository` la
 * vacía con `update` cuando la copia quedó escrita.
 */

/**
 * Namespaced after the application (`mi-cuaderno-de-ruta`) so the key cannot collide with
 * anything else served from the same origin during development, and versioned (`.v1`) so a
 * future change of the stored shape is a new key instead of a silent reinterpretation.
 */
const storageKey = 'mi-cuaderno-de-ruta.fletes.v1'

/** Text of a stored field: anything that is not a string is read as «no lo completé». */
const readText = (record: Record<string, unknown>, field: string): string => {
  const value = record[field]
  return typeof value === 'string' ? value : ''
}

/** One stored advance as an `Advance`, or `null` when it cannot be one (no identity, not an object). */
const asAdvance = (value: unknown): Advance | null => {
  if (typeof value !== 'object' || value === null) return null

  const record = value as Record<string, unknown>
  const id = record['id']
  if (typeof id !== 'string') return null

  const amount = record['amount']

  return {
    id,
    date: readText(record, 'date'),
    concept: readText(record, 'concept'),
    amount: typeof amount === 'number' && Number.isFinite(amount) ? amount : null,
  }
}

/**
 * One stored expense as an `Expense`, or `null` when it cannot be one (no identity, not an object).
 *
 * Lee los gastos **heredados**: los que la Historia 3a guardaba dentro del flete. Desde la
 * Historia 3b el gasto vive en su propia lista (`localStorageExpenseRepository`) y esta clave solo
 * la lee la migración. Por eso `tripId` llega en `null`: dentro del flete el gasto no necesita
 * decir de qué flete es, y la migración le escribe la identidad del flete que lo contenía.
 */
const asExpense = (value: unknown): Expense | null => {
  if (typeof value !== 'object' || value === null) return null

  const record = value as Record<string, unknown>
  const id = record['id']
  if (typeof id !== 'string') return null

  const amount = record['amount']

  return {
    id,
    tripId: null,
    date: readText(record, 'date'),
    concept: readText(record, 'concept'),
    amount: typeof amount === 'number' && Number.isFinite(amount) ? amount : null,
  }
}

/**
 * Las entradas de una lista guardada que tienen forma de registro.
 *
 * Un flete guardado antes de una historia no trae la clave, y uno escrito a mano puede traer
 * cualquier cosa: los dos casos se leen como una lista vacía, en vez de romper el listado entero,
 * y los registros que no tienen forma de registro se descartan de a uno, igual que los fletes.
 */
const readList = <T>(value: unknown, asItem: (entry: unknown) => T | null): T[] => {
  if (!Array.isArray(value)) return []

  const items: T[] = []
  for (const entry of value) {
    const item = asItem(entry)
    if (item !== null) items.push(item)
  }
  return items
}

/** The advances of one stored trip. */
/**
 * Los abonos de un flete guardado.
 *
 * Un flete guardado antes de la Historia 2 no trae la clave, y uno escrito a mano puede traer
 * cualquier cosa: los dos casos se leen como un flete sin abonos, en vez de romper el listado
 * entero. Los abonos que no tienen forma de abono se descartan de a uno, igual que los fletes.
 */
const readAdvances = (value: unknown): Advance[] => readList(value, asAdvance)

/**
 * Los gastos heredados de un flete guardado, con la misma tolerancia que los abonos.
 *
 * The legacy expenses of one stored trip: the only thing that still reads `trip.expenses`, and only
 * so `localStorageExpenseRepository` can move them to their own list and clear this one.
 */
const readExpenses = (value: unknown): Expense[] => readList(value, asExpense)

/** One stored entry as a `Trip`, or `null` when it cannot be one (no identity, not an object). */
const asTrip = (value: unknown): Trip | null => {
  if (typeof value !== 'object' || value === null) return null

  const record = value as Record<string, unknown>
  const id = record['id']
  if (typeof id !== 'string') return null

  const weight = record['weight']

  return {
    id,
    date: readText(record, 'date'),
    guide: readText(record, 'guide'),
    origin: readText(record, 'origin'),
    destination: readText(record, 'destination'),
    product: readText(record, 'product'),
    weight: typeof weight === 'number' && Number.isFinite(weight) ? weight : null,
    departure: readText(record, 'departure'),
    arrival: readText(record, 'arrival'),
    notes: readText(record, 'notes'),
    advances: readAdvances(record['advances']),
    expenses: readExpenses(record['expenses']),
  }
}

const readAll = (): Trip[] => {
  const raw = window.localStorage.getItem(storageKey)
  if (raw === null) return []

  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return []
  }
  if (!Array.isArray(parsed)) return []

  const trips: Trip[] = []
  for (const entry of parsed) {
    const trip = asTrip(entry)
    if (trip !== null) trips.push(trip)
  }
  return trips
}

export const localStorageTripRepository: TripRepository = {
  list: readAll,
  save: (trip) => {
    // Si esa identidad ya está guardada se reemplaza en su lugar: guardar dos veces el mismo flete
    // —reintentar después de un fallo de escritura— no puede dejar dos entradas iguales.
    const trips = readAll()
    const position = trips.findIndex((saved) => saved.id === trip.id)
    if (position === -1) trips.push(trip)
    else trips[position] = trip

    window.localStorage.setItem(storageKey, JSON.stringify(trips))
  },
  update: (trip) => {
    // Se lee primero, igual que al guardar: los otros fletes se reescriben tal como estaban.
    const trips = readAll()
    const position = trips.findIndex((saved) => saved.id === trip.id)
    if (position === -1) return false

    // Se reemplaza en su misma posición: lo guardado queda igual salvo ese flete, y el listado
    // sigue ordenando por fecha como hasta ahora.
    trips[position] = trip
    window.localStorage.setItem(storageKey, JSON.stringify(trips))
    return true
  },
}
