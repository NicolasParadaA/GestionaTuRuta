import type { QueryClient } from '@tanstack/react-query'
import type { Expense } from '../domain/expense'
import type { TrashedTrip, Trip } from '../domain/trip'
import { listExpensesFromApi } from './apiExpenseRepository'
import { listTrashFromApi, listTripsFromApi } from './apiTripRepository'

/** Shared cache keys for trips, expenses, a single trip detail and the trash list. */
export const queryKeys = {
  trips: ['trips'] as const,
  trip: (id: string) => ['trips', id] as const,
  expenses: ['expenses'] as const,
  trash: ['trips-trash'] as const,
}

/** Espera una lectura en vuelo de la lista para que su respuesta vieja no pise el cambio. */
async function settleTripsQuery(client: QueryClient): Promise<void> {
  const query = client.getQueryCache().find({ queryKey: queryKeys.trips, exact: true })
  if (query?.state.fetchStatus !== 'fetching') return
  await client
    .query({ queryKey: queryKeys.trips, queryFn: () => listTripsFromApi() })
    .catch(() => undefined)
}

/** Inserta o reemplaza el flete en la lista cacheada, si la lista ya tiene datos. */
function applyTripToList(client: QueryClient, trip: Trip): void {
  const trips = client.getQueryData<Trip[]>(queryKeys.trips)
  if (trips === undefined) return
  const exists = trips.some((saved) => saved.id === trip.id)
  client.setQueryData<Trip[]>(
    queryKeys.trips,
    exists ? trips.map((saved) => (saved.id === trip.id ? trip : saved)) : [...trips, trip],
  )
}

/**
 * Refleja un flete creado o actualizado en la lista y en su detalle cacheados. Si la lista tenía
 * una lectura en vuelo, la espera antes de aplicar el cambio para que una respuesta vieja no lo
 * pise; si nunca se leyó, la próxima pantalla la trae completa de la API.
 */
export async function storeTripInCache(client: QueryClient, trip: Trip): Promise<void> {
  client.setQueryData<Trip | null>(queryKeys.trip(trip.id), trip)
  applyTripToList(client, trip)
  await settleTripsQuery(client)
  applyTripToList(client, trip)
}

async function settleExpensesQuery(client: QueryClient): Promise<void> {
  const query = client.getQueryCache().find({ queryKey: queryKeys.expenses, exact: true })
  if (query?.state.fetchStatus !== 'fetching') return
  await client
    .query({ queryKey: queryKeys.expenses, queryFn: () => listExpensesFromApi() })
    .catch(() => undefined)
}

/** Quita los gastos del flete y agrega los entrantes con su `tripId`, como lo hace la API. */
function applyTripExpensesToCache(
  client: QueryClient,
  tripId: string,
  expenses: readonly Expense[],
): void {
  const current = client.getQueryData<Expense[]>(queryKeys.expenses)
  if (current === undefined) return

  const incoming = new Map<string, Expense>()
  for (const expense of expenses) {
    incoming.set(expense.id, { ...expense, tripId })
  }

  const next = current.filter((expense) => expense.tripId !== tripId)
  next.push(...incoming.values())
  client.setQueryData<Expense[]>(queryKeys.expenses, next)
}

/**
 * Refleja el reemplazo de los gastos de un flete con el mismo orden que la API: se quitan los de
 * ese flete y los entrantes se agregan al final. Espera cualquier lectura en vuelo para no dejar
 * una respuesta vieja por encima del reemplazo; si la lista no estaba en caché, la próxima
 * pantalla la trae completa de la API.
 */
export async function storeTripExpensesInCache(
  client: QueryClient,
  tripId: string,
  expenses: readonly Expense[],
): Promise<void> {
  applyTripExpensesToCache(client, tripId, expenses)
  await settleExpensesQuery(client)
  applyTripExpensesToCache(client, tripId, expenses)
}

/** Refleja la lista completa que devolvió la API al crear, editar o eliminar un gasto. */
export async function storeAllExpensesInCache(
  client: QueryClient,
  expenses: readonly Expense[],
): Promise<void> {
  client.setQueryData<Expense[]>(queryKeys.expenses, [...expenses])
  const query = client.getQueryCache().find({ queryKey: queryKeys.expenses, exact: true })
  if (query?.state.fetchStatus !== 'fetching') return
  await settleExpensesQuery(client)
  client.setQueryData<Expense[]>(queryKeys.expenses, [...expenses])
}

/** Waits for an in-flight trash read so an older response cannot overwrite a mutation. */
async function settleTrashQuery(client: QueryClient): Promise<void> {
  const query = client.getQueryCache().find({ queryKey: queryKeys.trash, exact: true })
  if (query?.state.fetchStatus !== 'fetching') return
  await client
    .query({ queryKey: queryKeys.trash, queryFn: () => listTrashFromApi() })
    .catch(() => undefined)
}

/** Removes a soft-deleted trip and its expenses from the active caches. */
export async function storeTripTrashedInCache(
  client: QueryClient,
  tripId: string,
): Promise<void> {
  await Promise.all([settleTripsQuery(client), settleExpensesQuery(client)])

  client.setQueryData<Trip[]>(queryKeys.trips, (trips) =>
    trips === undefined ? trips : trips.filter((trip) => trip.id !== tripId),
  )
  client.setQueryData<Expense[]>(queryKeys.expenses, (expenses) =>
    expenses === undefined
      ? expenses
      : expenses.filter((expense) => expense.tripId !== tripId),
  )
  client.removeQueries({ queryKey: queryKeys.trip(tripId), exact: true })
}

/** Returns a restored trip and its preserved expenses to the active caches and removes it from trash. */
export async function storeTripRestoredInCache(
  client: QueryClient,
  restored: Trip,
  trashed: TrashedTrip,
): Promise<void> {
  await Promise.all([
    settleTripsQuery(client),
    settleExpensesQuery(client),
    settleTrashQuery(client),
  ])

  const trips = client.getQueryData<Trip[]>(queryKeys.trips)
  if (trips !== undefined) {
    const exists = trips.some((trip) => trip.id === restored.id)
    client.setQueryData<Trip[]>(
      queryKeys.trips,
      exists
        ? trips.map((trip) => (trip.id === restored.id ? restored : trip))
        : [...trips, restored],
    )
  }

  const expenses = client.getQueryData<Expense[]>(queryKeys.expenses)
  if (expenses !== undefined) {
    const existingIds = new Set(expenses.map((expense) => expense.id))
    const additions = trashed.expenses.filter((expense) => !existingIds.has(expense.id))
    client.setQueryData<Expense[]>(queryKeys.expenses, [...expenses, ...additions])
  }

  client.setQueryData<Trip | null>(queryKeys.trip(restored.id), restored)
  client.setQueryData<TrashedTrip[]>(queryKeys.trash, (trash) =>
    trash === undefined ? trash : trash.filter((trip) => trip.id !== restored.id),
  )
}

/** Removes a permanently deleted trip from the trash cache. */
export async function storeTripPermanentlyDeletedFromCache(
  client: QueryClient,
  tripId: string,
): Promise<void> {
  await settleTrashQuery(client)
  client.setQueryData<TrashedTrip[]>(queryKeys.trash, (trash) =>
    trash === undefined ? trash : trash.filter((trip) => trip.id !== tripId),
  )
}

/** Removes a trip from the active list, detail and expense caches (server discard/reload). */
export function storeTripRemovedFromCache(client: QueryClient, tripId: string): void {
  client.setQueryData<Trip[]>(queryKeys.trips, (trips) =>
    trips === undefined ? trips : trips.filter((trip) => trip.id !== tripId),
  )
  client.setQueryData<Expense[]>(queryKeys.expenses, (expenses) =>
    expenses === undefined
      ? expenses
      : expenses.filter((expense) => expense.tripId !== tripId),
  )
  client.removeQueries({ queryKey: queryKeys.trip(tripId), exact: true })
}

/** Upserts a trashed trip into the trash cache when that query is already loaded. */
export function storeTrashedTripInCache(client: QueryClient, trashed: TrashedTrip): void {
  client.setQueryData<TrashedTrip[]>(queryKeys.trash, (trash) => {
    if (trash === undefined) return [trashed]
    return [trashed, ...trash.filter((trip) => trip.id !== trashed.id)]
  })
}

/** Removes one trip from the trash cache without requiring a network read. */
export function storeTrashedTripRemovedFromCache(client: QueryClient, tripId: string): void {
  client.setQueryData<TrashedTrip[]>(queryKeys.trash, (trash) =>
    trash === undefined ? trash : trash.filter((trip) => trip.id !== tripId),
  )
}
