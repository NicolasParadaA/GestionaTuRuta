import {
  advanceConceptForSaveOf,
  normalizeAdvanceCategory,
  type Advance,
} from '../domain/advance'
import { normalizeFuelPaymentMethod, type FuelLoad } from '../domain/fuelLoad'
import type { TrashedTrip, Trip } from '../domain/trip'
import { asExpense } from './apiExpenseRepository'
import {
  fetchRead,
  fetchWrite,
  httpRequestError,
  invalidPayloadError,
  readJsonPayload,
  type ApiRequestOptions,
} from '../../../shared/api/http'
import { readBoolean, readFiniteNumber, readList, readText } from './recordReaders'

/**
 * Adapter de fletes contra la API HTTP (`GET /trips`, `GET /trips/:id`, `POST /trips` y
 * `PUT /trips/:id`, relativos al origen que sirve la app y proxeados por Vite hacia Express).
 *
 * La API devuelve el núcleo del flete tal como lo guarda PostgreSQL (`TripRecord`) junto con las
 * listas del flete (`fuelLoads` y `advances`). Los gastos no viajan en el flete: se leen de la API
 * con `listExpensesFromApi` (`GET /expenses`), así que el flete llega con `expenses: []`. Un
 * registro sin identidad se descarta para que un payload inesperado no rompa el listado entero.
 */

const tripsEndpoint = '/trips'

/**
 * Los campos que la API guarda: el núcleo, las cargas de combustible y los abonos. Los gastos
 * todavía no viven en la base, así que no se envían.
 */
const tripPayload = (trip: Trip) => ({
  id: trip.id,
  finished: trip.finished,
  updatedAt: trip.updatedAt,
  date: trip.date,
  deliveryDate: trip.deliveryDate,
  freightValue: trip.freightValue,
  guide: trip.guide,
  origin: trip.origin,
  destination: trip.destination,
  product: trip.product,
  weight: trip.weight,
  startOdometer: trip.startOdometer,
  endOdometer: trip.endOdometer,
  fuelLoads: trip.fuelLoads.map((load) => ({
    id: load.id,
    odometer: load.odometer,
    liters: load.liters,
    amount: load.amount,
    paymentMethod: load.paymentMethod,
    fuelDate: (load.fuelDate ?? '') === '' ? null : load.fuelDate,
    fuelGuide:
      (load.fuelGuide ?? '').trim() === '' ? null : (load.fuelGuide ?? '').trim(),
    creditPaid: load.creditPaid === true,
    creditPaidAt: load.creditPaidAt ?? null,
  })),
  advances: trip.advances.map((advance) => ({
    id: advance.id,
    date: advance.date,
    concept: advanceConceptForSaveOf(advance),
    amount: advance.amount,
    category: normalizeAdvanceCategory(advance.category),
  })),
  departure: trip.departure,
  arrival: trip.arrival,
  notes: trip.notes,
})

/** Una fecha nullable de la API: una cadena vacía o ausente se lee como `null`. */
const readNullableDate = (record: Record<string, unknown>, field: string): string | null => {
  const value = record[field]
  return typeof value === 'string' && value !== '' ? value : null
}

/** Una carga de combustible de la API como `FuelLoad`, o `null` cuando no tiene la forma mínima. */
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
    paymentMethod: normalizeFuelPaymentMethod(record['paymentMethod']),
    fuelDate: readText(record, 'fuelDate'),
    fuelGuide: readText(record, 'fuelGuide'),
    creditPaid: readBoolean(record, 'creditPaid'),
    creditPaidAt: readNullableDate(record, 'creditPaidAt'),
  }
}

/** Las cargas de la API en su orden guardado; ausentes o inválidas se leen como lista vacía. */
const readFuelLoads = (value: unknown): FuelLoad[] => readList(value, asFuelLoad)

/** Un abono de la API como `Advance`, o `null` cuando no tiene la forma mínima. */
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
    category: normalizeAdvanceCategory(record['category']),
  }
}

/** Los abonos de la API en su orden guardado; ausentes o inválidos se leen como lista vacía. */
const readAdvances = (value: unknown): Advance[] => readList(value, asAdvance)

/** Un registro de la API como `Trip`, o `null` cuando no tiene la identidad mínima. */
const asTrip = (value: unknown): Trip | null => {
  if (typeof value !== 'object' || value === null) return null

  const record = value as Record<string, unknown>
  const id = record['id']
  if (typeof id !== 'string') return null

  return {
    id,
    finished: readBoolean(record, 'finished'),
    updatedAt: readText(record, 'updatedAt'),
    date: readText(record, 'date'),
    deliveryDate: readNullableDate(record, 'deliveryDate'),
    freightValue: readFiniteNumber(record, 'freightValue'),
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
    expenses: [],
  }
}

/** A trashed trip record from the API, or `null` when identity or deletion time is missing. */
const asTrashedTrip = (value: unknown): TrashedTrip | null => {
  const trip = asTrip(value)
  if (trip === null) return null

  const record = value as Record<string, unknown>
  const deletedAt = record['deletedAt']
  if (typeof deletedAt !== 'string' || deletedAt === '') return null

  return {
    ...trip,
    deletedAt,
    expenses: readList(record['expenses'], asExpense),
  }
}

/**
 * Lista los fletes guardados en la API. Falla con un mensaje técnico claro cuando la respuesta no
 * es exitosa o no trae una lista, para que la pantalla decida cómo seguir.
 */
export async function listTripsFromApi(options: ApiRequestOptions = {}): Promise<Trip[]> {
  const response = await fetchRead(
    tripsEndpoint,
    { headers: { Accept: 'application/json' } },
    options,
  )

  if (!response.ok) {
    throw httpRequestError(
      `Failed to list trips: GET ${tripsEndpoint} responded ${response.status}`,
      response.status,
    )
  }

  const payload = await readJsonPayload(
    response,
    `Failed to list trips: GET ${tripsEndpoint} did not return an array`,
  )
  if (!Array.isArray(payload)) {
    throw invalidPayloadError(
      `Failed to list trips: GET ${tripsEndpoint} did not return an array`,
    )
  }

  const trips: Trip[] = []
  for (const entry of payload) {
    const trip = asTrip(entry)
    if (trip === null) continue
    trips.push(trip)
  }
  return trips
}

/**
 * Obtiene un flete guardado en la API por su `id`. Devuelve `null` cuando la API responde 404,
 * para que la pantalla muestre el aviso de flete inexistente; falla con un mensaje técnico claro
 * ante cualquier otra respuesta no exitosa o un payload sin forma de flete.
 */
export async function getTripFromApi(
  id: string,
  options: ApiRequestOptions = {},
): Promise<Trip | null> {
  const endpoint = `${tripsEndpoint}/${encodeURIComponent(id)}`
  const response = await fetchRead(
    endpoint,
    { headers: { Accept: 'application/json' } },
    options,
  )

  if (response.status === 404) return null
  if (!response.ok) {
    throw httpRequestError(
      `Failed to get trip: GET ${endpoint} responded ${response.status}`,
      response.status,
    )
  }

  const payload = await readJsonPayload(
    response,
    `Failed to get trip: GET ${endpoint} did not return a trip`,
  )
  const trip = asTrip(payload)
  if (trip === null) {
    throw invalidPayloadError(`Failed to get trip: GET ${endpoint} did not return a trip`)
  }

  return trip
}

/**
 * Crea un flete en la API con su núcleo, sus cargas de combustible y sus abonos y devuelve el
 * registro guardado como `Trip`. Falla con un mensaje técnico claro cuando la respuesta no es
 * exitosa o no trae un flete válido, para que el formulario decida cómo seguir.
 */
export async function createTripInApi(
  trip: Trip,
  options: ApiRequestOptions = {},
): Promise<Trip> {
  const response = await fetchWrite(
    tripsEndpoint,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(tripPayload(trip)),
    },
    options,
  )

  if (!response.ok) {
    throw httpRequestError(
      `Failed to create trip: POST ${tripsEndpoint} responded ${response.status}`,
      response.status,
    )
  }

  const payload = await readJsonPayload(
    response,
    `Failed to create trip: POST ${tripsEndpoint} did not return a trip`,
  )
  const created = asTrip(payload)
  if (created === null) {
    throw invalidPayloadError(
      `Failed to create trip: POST ${tripsEndpoint} did not return a trip`,
    )
  }

  return created
}

/**
 * Marca o reabre un flete en la API (`PUT /trips/:id/finished`) y devuelve el flete actualizado con
 * sus cargas y abonos. Falla con un mensaje técnico claro ante una respuesta no exitosa o un
 * payload sin forma de flete.
 */
export async function setTripFinishedInApi(
  id: string,
  finished: boolean,
  options: ApiRequestOptions = {},
): Promise<Trip> {
  const endpoint = `${tripsEndpoint}/${encodeURIComponent(id)}/finished`
  const response = await fetchWrite(
    endpoint,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ finished }),
    },
    options,
  )

  if (!response.ok) {
    throw httpRequestError(
      `Failed to set trip finished: PUT ${endpoint} responded ${response.status}`,
      response.status,
    )
  }

  const payload = await readJsonPayload(
    response,
    `Failed to set trip finished: PUT ${endpoint} did not return a trip`,
  )
  const updated = asTrip(payload)
  if (updated === null) {
    throw invalidPayloadError(
      `Failed to set trip finished: PUT ${endpoint} did not return a trip`,
    )
  }

  return updated
}

/**
 * Actualiza en la API el núcleo, las cargas de combustible y los abonos de un flete existente y
 * devuelve el registro guardado como `Trip`. Falla con un mensaje técnico claro ante una respuesta
 * no exitosa o un payload sin forma de flete.
 */
export async function updateTripInApi(
  trip: Trip,
  options: ApiRequestOptions = {},
): Promise<Trip> {
  const endpoint = `${tripsEndpoint}/${encodeURIComponent(trip.id)}`
  const response = await fetchWrite(
    endpoint,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(tripPayload(trip)),
    },
    options,
  )

  if (!response.ok) {
    throw httpRequestError(
      `Failed to update trip: PUT ${endpoint} responded ${response.status}`,
      response.status,
    )
  }

  const payload = await readJsonPayload(
    response,
    `Failed to update trip: PUT ${endpoint} did not return a trip`,
  )
  const updated = asTrip(payload)
  if (updated === null) {
    throw invalidPayloadError(`Failed to update trip: PUT ${endpoint} did not return a trip`)
  }

  return updated
}

/**
 * Marca o revierte el pago de una carga de crédito mediante el endpoint dedicado
 * (`PUT /trips/:tripId/fuel-loads/:loadId/credit`) y devuelve el flete actualizado. Funciona
 * también en fletes terminados (S9). Falla con un mensaje técnico claro ante una respuesta no
 * exitosa o un payload sin forma de flete.
 */
export async function setFuelLoadCreditPaidInApi(
  tripId: string,
  loadId: string,
  paid: boolean,
  paidAt?: string | null,
  options: ApiRequestOptions = {},
): Promise<Trip> {
  const endpoint = `${tripsEndpoint}/${encodeURIComponent(tripId)}/fuel-loads/${encodeURIComponent(loadId)}/credit`
  const body = paidAt === undefined ? { paid } : { paid, paidAt }
  const response = await fetchWrite(
    endpoint,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(body),
    },
    options,
  )

  if (!response.ok) {
    throw httpRequestError(
      `Failed to set fuel load credit: PUT ${endpoint} responded ${response.status}`,
      response.status,
    )
  }

  const payload = await readJsonPayload(
    response,
    `Failed to set fuel load credit: PUT ${endpoint} did not return a trip`,
  )
  const updated = asTrip(payload)
  if (updated === null) {
    throw invalidPayloadError(
      `Failed to set fuel load credit: PUT ${endpoint} did not return a trip`,
    )
  }

  return updated
}

/** Lists trashed trips ordered by most recently deleted first with their preserved expenses. */
export async function listTrashFromApi(
  options: ApiRequestOptions = {},
): Promise<TrashedTrip[]> {
  const endpoint = `${tripsEndpoint}/trash`
  const response = await fetchRead(
    endpoint,
    { headers: { Accept: 'application/json' } },
    options,
  )

  if (!response.ok) {
    throw httpRequestError(
      `Failed to list trash trips: GET ${endpoint} responded ${response.status}`,
      response.status,
    )
  }

  const payload = await readJsonPayload(
    response,
    `Failed to list trash trips: GET ${endpoint} did not return an array`,
  )
  if (!Array.isArray(payload)) {
    throw invalidPayloadError(
      `Failed to list trash trips: GET ${endpoint} did not return an array`,
    )
  }

  const trashed: TrashedTrip[] = []
  for (const entry of payload) {
    const trip = asTrashedTrip(entry)
    if (trip !== null) trashed.push(trip)
  }
  return trashed
}

/** Soft-deletes a trip and its internal data to the trash (`DELETE /trips/:id`). */
export async function trashTripInApi(
  id: string,
  options: ApiRequestOptions = {},
): Promise<void> {
  const endpoint = `${tripsEndpoint}/${encodeURIComponent(id)}`
  const response = await fetchWrite(
    endpoint,
    {
      method: 'DELETE',
      headers: { Accept: 'application/json' },
    },
    options,
  )

  if (!response.ok) {
    throw httpRequestError(
      `Failed to trash trip: DELETE ${endpoint} responded ${response.status}`,
      response.status,
    )
  }
}

/** Restores a trashed trip with its internal data (`POST /trips/:id/restore`). */
export async function restoreTripInApi(
  id: string,
  options: ApiRequestOptions = {},
): Promise<Trip> {
  const endpoint = `${tripsEndpoint}/${encodeURIComponent(id)}/restore`
  const response = await fetchWrite(
    endpoint,
    {
      method: 'POST',
      headers: { Accept: 'application/json' },
    },
    options,
  )

  if (!response.ok) {
    throw httpRequestError(
      `Failed to restore trip: POST ${endpoint} responded ${response.status}`,
      response.status,
    )
  }

  const payload = await readJsonPayload(
    response,
    `Failed to restore trip: POST ${endpoint} did not return a trip`,
  )
  const restored = asTrip(payload)
  if (restored === null) {
    throw invalidPayloadError(
      `Failed to restore trip: POST ${endpoint} did not return a trip`,
    )
  }

  return restored
}

/** Permanently deletes a trashed trip (`DELETE /trips/:id/permanent`). */
export async function permanentlyDeleteTripInApi(
  id: string,
  options: ApiRequestOptions = {},
): Promise<void> {
  const endpoint = `${tripsEndpoint}/${encodeURIComponent(id)}/permanent`
  const response = await fetchWrite(
    endpoint,
    {
      method: 'DELETE',
      headers: { Accept: 'application/json' },
    },
    options,
  )

  if (!response.ok) {
    throw httpRequestError(
      `Failed to permanently delete trip: DELETE ${endpoint} responded ${response.status}`,
      response.status,
    )
  }
}
