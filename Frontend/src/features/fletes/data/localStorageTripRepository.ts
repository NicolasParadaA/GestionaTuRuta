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
    window.localStorage.setItem(storageKey, JSON.stringify([...readAll(), trip]))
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
