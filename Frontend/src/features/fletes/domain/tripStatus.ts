import { normalizeDate } from '../../../shared/lib/date'
import { isContentfulExpense, type Expense } from './expense'
import { isContentfulFuelLoad } from './fuelLoad'
import type { Trip } from './trip'

/** Estado derivado del contenido del flete, no de un campo guardado. */
export type TripStatus = 'draft' | 'in_route' | 'completed'

/** Los chips de «Mis fletes» y de Inicio: todos o un estado derivado. */
export type TripFilter = 'all' | TripStatus

export const tripStatusLabels: Record<TripStatus, string> = {
  draft: 'En borrador',
  in_route: 'En ruta',
  completed: 'Completado',
}

export const tripFilterLabels: Record<TripFilter, string> = {
  all: 'Todos',
  draft: 'En borrador',
  in_route: 'En ruta',
  completed: 'Completados',
}

/** Los filtros en el orden en que se muestran los chips. */
export const tripFilters: readonly TripFilter[] = ['all', 'draft', 'in_route', 'completed']

type TripStatusInput = Pick<Trip, 'origin' | 'destination' | 'product' | 'arrival'>
type TripFilterInput = TripStatusInput & Pick<Trip, 'finished'>

/**
 * Estado del flete según su contenido (S7): falta origen, destino o producto es un borrador; con
 * los tres cargados y hora de llegada es «Completado»; en el resto va «En ruta».
 */
export function tripStatusOf(trip: TripStatusInput): TripStatus {
  if (trip.origin === '' || trip.destination === '' || trip.product === '') return 'draft'
  return trip.arrival !== '' ? 'completed' : 'in_route'
}

/**
 * Si el flete pertenece al filtro elegido; `all` deja pasar a todos. «Completados» muestra solo
 * los fletes marcados como Terminado (`finished`), aunque les falten datos; un flete abierto con
 * hora de llegada conserva el estado derivado Completado pero sigue en «Sin terminar» y no se
 * mezcla en ese filtro.
 */
export function matchesTripFilter(trip: TripFilterInput, filter: TripFilter): boolean {
  if (filter === 'all') return true
  if (filter === 'completed') return trip.finished
  if (trip.finished) return false
  return tripStatusOf(trip) === filter
}

/**
 * Mensaje exacto del estado vacío de «Mis fletes» según el filtro activo (S7): Completados sin
 * coincidencias tiene su propio texto, distinto del vacío general y del resto de los filtros.
 */
export function tripFilterEmptyMessageOf(filter: TripFilter): string {
  return filter === 'completed'
    ? 'No hay fletes completados'
    : 'No hay fletes que coincidan con este filtro.'
}

/** Qué le falta a un borrador dentro de las secciones que la tarjeta resume. */
export type DraftMissing = 'fuel-and-expenses' | 'fuel' | 'expenses'

export const draftMissingLabels: Record<DraftMissing, string> = {
  'fuel-and-expenses': 'Faltan combustible y gastos',
  fuel: 'Falta combustible',
  expenses: 'Falta gasto',
}

type DraftInput = Pick<Trip, 'id' | 'fuelLoads'>

/**
 * Qué le falta a un borrador: combustible con contenido, gasto del flete con contenido, ambos o
 * ninguno (`null`). Los gastos se filtran por `tripId`, así que se puede pasar la lista completa.
 */
export function draftMissingOf(
  trip: DraftInput,
  expenses: readonly Expense[],
): DraftMissing | null {
  const hasFuel = trip.fuelLoads.some(isContentfulFuelLoad)
  const hasExpenses = expenses.some(
    (expense) => expense.tripId === trip.id && isContentfulExpense(expense),
  )

  if (!hasFuel && !hasExpenses) return 'fuel-and-expenses'
  if (!hasFuel) return 'fuel'
  if (!hasExpenses) return 'expenses'
  return null
}

/** El aviso exacto del borrador («Faltan combustible y gastos», etc.), o `null` si no falta nada. */
export function draftMissingHintOf(
  trip: DraftInput,
  expenses: readonly Expense[],
): string | null {
  const missing = draftMissingOf(trip, expenses)
  return missing === null ? null : draftMissingLabels[missing]
}

const savedTimeOf = (trip: Pick<Trip, 'updatedAt'>): number | null => {
  const text = trip.updatedAt.trim()
  if (text === '') return null
  const time = new Date(text).getTime()
  return Number.isNaN(time) ? null : time
}

const compareOptionalTime = (left: number | null, right: number | null): number => {
  if (left === right) return 0
  if (left === null) return -1
  if (right === null) return 1
  return left < right ? -1 : 1
}

/**
 * El borrador con `updatedAt` más reciente, o `null` si no hay borradores.
 *
 * Un `updatedAt` válido siempre gana sobre uno vacío o ilegible (los fletes legados). Los empates
 * se resuelven de forma determinista por la fecha del flete más nueva y, si también coincide, por
 * la última posición en la lista recibida.
 */
export function latestDraftOf(trips: readonly Trip[]): Trip | null {
  let latest: Trip | null = null
  let latestTime: number | null = null
  let latestDate = ''

  for (const trip of trips) {
    if (tripStatusOf(trip) !== 'draft') continue

    const time = savedTimeOf(trip)
    const date = normalizeDate(trip.date)
    const timeComparison = compareOptionalTime(time, latestTime)
    const candidateWins =
      latest === null ||
      timeComparison > 0 ||
      (timeComparison === 0 && date >= latestDate)

    if (candidateWins) {
      latest = trip
      latestTime = time
      latestDate = date
    }
  }

  return latest
}

/** Contadores que Inicio necesita: todos los fletes guardados y cuántos son borradores. */
export type TripCounts = {
  total: number
  drafts: number
}

export function tripCountsOf(trips: readonly Trip[]): TripCounts {
  let drafts = 0
  for (const trip of trips) {
    if (tripStatusOf(trip) === 'draft') drafts += 1
  }
  return { total: trips.length, drafts }
}
