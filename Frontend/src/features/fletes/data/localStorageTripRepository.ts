import type { Advance } from '../domain/advance'
import { normalizeExpenseCategory, type Expense } from '../domain/expense'
import type { FuelLoad } from '../domain/fuelLoad'
import type { Trip } from '../domain/trip'
import type { TripRepository } from './tripRepository'
import {
  readBoolean,
  readFiniteNumber,
  readList,
  readStoredArray,
  readText,
  writeStoredArray,
} from './storedRecords'

/**
 * Adapter that keeps the trips in this browser (`localStorage`), behind the `TripRepository`
 * port. Los adaptadores de este directorio concentran el acceso a `localStorage`; ningún
 * componente de UI lo toca.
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

/** One stored advance as an `Advance`, or `null` when it cannot be one (no identity, not an object). */
const asAdvance = (value: unknown): Advance | null => {
  if (typeof value !== 'object' || value === null) return null

  const record = value as Record<string, unknown>
  const id = record['id']
  if (typeof id !== 'string') return null

  return {
    id,
    date: readText(record, 'date'),
    concept: readText(record, 'concept'),
    amount: readFiniteNumber(record, 'amount'),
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

  return {
    id,
    tripId: null,
    date: readText(record, 'date'),
    concept: readText(record, 'concept'),
    amount: readFiniteNumber(record, 'amount'),
    category: normalizeExpenseCategory(record['category']),
    needsReview: readBoolean(record, 'needsReview'),
  }
}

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

/** Una carga de combustible guardada, o `null` cuando no tiene la forma mínima. */
const asFuelLoad = (value: unknown): FuelLoad | null => {
  if (typeof value !== 'object' || value === null) return null

  const record = value as Record<string, unknown>
  const id = record['id']
  if (typeof id !== 'string') return null

  return {
    id,
    odometer: readFiniteNumber(record, 'odometer'),
    liters: readFiniteNumber(record, 'liters'),
    amount: readFiniteNumber(record, 'amount'),
  }
}

/** Las cargas de combustible de un flete guardado; un flete anterior no trae la clave y lee `[]`. */
const readFuelLoads = (value: unknown): FuelLoad[] => readList(value, asFuelLoad)

/** One stored entry as a `Trip`, or `null` when it cannot be one (no identity, not an object). */
const asTrip = (value: unknown): Trip | null => {
  if (typeof value !== 'object' || value === null) return null

  const record = value as Record<string, unknown>
  const id = record['id']
  if (typeof id !== 'string') return null

  return {
    id,
    updatedAt: readText(record, 'updatedAt'),
    date: readText(record, 'date'),
    guide: readText(record, 'guide'),
    origin: readText(record, 'origin'),
    destination: readText(record, 'destination'),
    product: readText(record, 'product'),
    weight: readFiniteNumber(record, 'weight'),
    startOdometer: readFiniteNumber(record, 'startOdometer'),
    endOdometer: readFiniteNumber(record, 'endOdometer'),
    fuelLoads: readFuelLoads(record['fuelLoads']),
    departure: readText(record, 'departure'),
    arrival: readText(record, 'arrival'),
    notes: readText(record, 'notes'),
    advances: readAdvances(record['advances']),
    expenses: readExpenses(record['expenses']),
  }
}

export const localStorageTripRepository: TripRepository = {
  list: () => readStoredArray(storageKey, asTrip),
  update: (trip) => {
    // Se lee primero, igual que al guardar: los otros fletes se reescriben tal como estaban.
    const trips = readStoredArray(storageKey, asTrip)
    const position = trips.findIndex((saved) => saved.id === trip.id)
    if (position === -1) return false

    // Se reemplaza en su misma posición: lo guardado queda igual salvo ese flete, y el listado
    // sigue ordenando por fecha como hasta ahora.
    trips[position] = trip
    writeStoredArray(storageKey, trips)
    return true
  },
}

/**
 * Almacén transitorio de las listas anidadas de los fletes creados en la API.
 *
 * Hasta que las historias de combustible y abonos migren sus tablas, la API solo guarda el
 * núcleo del flete. Para no perder lo que el chofer anotó en el alta, estas listas se conservan
 * en el navegador con la misma identidad del flete y se rehidratan al leerlo.
 */
const nestedListsStorageKey = 'mi-cuaderno-de-ruta.fletes-anidados.v1'

export interface TripNestedLists {
  id: string
  advances: Advance[]
  fuelLoads: FuelLoad[]
}

const asTripNestedLists = (value: unknown): TripNestedLists | null => {
  if (typeof value !== 'object' || value === null) return null

  const record = value as Record<string, unknown>
  const id = record['id']
  if (typeof id !== 'string') return null

  return {
    id,
    advances: readAdvances(record['advances']),
    fuelLoads: readFuelLoads(record['fuelLoads']),
  }
}

/** Lee las listas anidadas guardadas localmente para los fletes que aún no las tienen en la API. */
export const readTripNestedLists = (): readonly TripNestedLists[] =>
  readStoredArray(nestedListsStorageKey, asTripNestedLists)

/**
 * Guarda las listas anidadas de un flete creado en la API. Si no trae abonos ni cargas, no
 * ensucia el almacén; si ya existía una entrada para ese id, la reemplaza.
 */
export const saveTripNestedLists = (trip: Trip): void => {
  if (trip.advances.length === 0 && trip.fuelLoads.length === 0) return

  const lists = [...readTripNestedLists()]
  const position = lists.findIndex((saved) => saved.id === trip.id)
  const entry: TripNestedLists = {
    id: trip.id,
    advances: trip.advances.map((advance) => ({ ...advance })),
    fuelLoads: trip.fuelLoads.map((fuelLoad) => ({ ...fuelLoad })),
  }
  if (position === -1) lists.push(entry)
  else lists[position] = entry

  writeStoredArray(nestedListsStorageKey, lists)
}
