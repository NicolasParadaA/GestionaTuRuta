import type { Trip } from '../domain/trip'
import { readTripNestedLists, saveTripNestedLists } from './localStorageTripRepository'
import { readFiniteNumber, readText } from './storedRecords'

/**
 * Adapter de fletes contra la API HTTP (`GET /trips` y `POST /trips`, relativos al origen que
 * sirve la app y proxeados por Vite hacia Express).
 *
 * La API devuelve el núcleo del flete tal como lo guarda PostgreSQL (`TripRecord`); el dominio del
 * frontend espera además las listas anidadas. Mientras esas listas viven en el navegador
 * (historias 5–7), se rehidratan desde el almacén transitorio de `localStorageTripRepository`,
 * y un registro sin identidad se descarta igual que en `localStorageTripRepository` para que un
 * payload inesperado no rompa el listado entero.
 */

const tripsEndpoint = '/trips'

/**
 * Los campos del núcleo que la API guarda. Las listas anidadas (`fuelLoads`, `advances`,
 * `expenses`) todavía no viven en la base, así que no se envían.
 */
const tripCorePayload = (trip: Trip) => ({
  id: trip.id,
  updatedAt: trip.updatedAt,
  date: trip.date,
  guide: trip.guide,
  origin: trip.origin,
  destination: trip.destination,
  product: trip.product,
  weight: trip.weight,
  startOdometer: trip.startOdometer,
  endOdometer: trip.endOdometer,
  departure: trip.departure,
  arrival: trip.arrival,
  notes: trip.notes,
})

/** Un registro de la API como `Trip`, o `null` cuando no tiene la identidad mínima. */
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
    fuelLoads: [],
    departure: readText(record, 'departure'),
    arrival: readText(record, 'arrival'),
    notes: readText(record, 'notes'),
    advances: [],
    expenses: [],
  }
}

/**
 * Lista los fletes guardados en la API. Falla con un mensaje técnico claro cuando la respuesta no
 * es exitosa o no trae una lista, para que la pantalla decida cómo seguir.
 */
export async function listTripsFromApi(): Promise<Trip[]> {
  const response = await fetch(tripsEndpoint, { headers: { Accept: 'application/json' } })

  if (!response.ok) {
    throw new Error(`Failed to list trips: GET ${tripsEndpoint} responded ${response.status}`)
  }

  const payload: unknown = await response.json()
  if (!Array.isArray(payload)) {
    throw new Error(`Failed to list trips: GET ${tripsEndpoint} did not return an array`)
  }

  const storedNestedLists = readTripNestedLists()
  const trips: Trip[] = []
  for (const entry of payload) {
    const trip = asTrip(entry)
    if (trip === null) continue
    const nested = storedNestedLists.find((saved) => saved.id === trip.id)
    trips.push(nested === undefined ? trip : { ...trip, advances: nested.advances, fuelLoads: nested.fuelLoads })
  }
  return trips
}

/**
 * Crea un flete en la API con los campos de su núcleo y devuelve el registro guardado como
 * `Trip`. Falla con un mensaje técnico claro cuando la respuesta no es exitosa o no trae un
 * flete válido, para que el formulario decida cómo seguir.
 */
export async function createTripInApi(trip: Trip): Promise<Trip> {
  // Las listas anidadas se guardan antes de crear el flete: si el almacén falla, el alta no llega
  // a la API y el formulario conserva los valores a la vista; si la API falla, reintentar reusa
  // la misma identidad y las listas siguen disponibles.
  saveTripNestedLists(trip)

  const response = await fetch(tripsEndpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(tripCorePayload(trip)),
  })

  if (!response.ok) {
    throw new Error(`Failed to create trip: POST ${tripsEndpoint} responded ${response.status}`)
  }

  const payload: unknown = await response.json()
  const created = asTrip(payload)
  if (created === null) {
    throw new Error(`Failed to create trip: POST ${tripsEndpoint} did not return a trip`)
  }

  return { ...created, advances: trip.advances, fuelLoads: trip.fuelLoads }
}
