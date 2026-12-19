import { useQuery, type QueryClient } from '@tanstack/react-query'
import type { Expense } from '../domain/expense'
import type { Trip } from '../domain/trip'
import { listExpensesFromApi } from './apiExpenseRepository'
import { getTripFromApi, listTripsFromApi } from './apiTripRepository'

/** Claves compartidas de la caché de fletes, gastos y el detalle de un flete. */
export const queryKeys = {
  trips: ['trips'] as const,
  trip: (id: string) => ['trips', id] as const,
  expenses: ['expenses'] as const,
}

export function useTripsQuery() {
  return useQuery({ queryKey: queryKeys.trips, queryFn: listTripsFromApi })
}

export function useExpensesQuery() {
  return useQuery({ queryKey: queryKeys.expenses, queryFn: listExpensesFromApi })
}

export function useTripQuery(tripId: string) {
  return useQuery({
    queryKey: queryKeys.trip(tripId),
    queryFn: () => getTripFromApi(tripId),
    enabled: tripId !== '',
  })
}

/** Espera una lectura en vuelo de la lista para que su respuesta vieja no pise el cambio. */
async function settleTripsQuery(client: QueryClient): Promise<void> {
  const query = client.getQueryCache().find({ queryKey: queryKeys.trips, exact: true })
  if (query?.state.fetchStatus !== 'fetching') return
  await client
    .query({ queryKey: queryKeys.trips, queryFn: listTripsFromApi })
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
    .query({ queryKey: queryKeys.expenses, queryFn: listExpensesFromApi })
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
