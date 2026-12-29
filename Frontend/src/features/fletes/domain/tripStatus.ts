import { normalizeDate } from '../../../shared/lib/date'
import { isContentfulExpense, type Expense } from './expense'
import { isContentfulFuelLoad } from './fuelLoad'
import type { Trip } from './trip'

/** Estado del flete: los campos faltantes lo dejan en borrador y `finished` decide si está completado. */
export type TripStatus = 'draft' | 'in_route' | 'completed'

/** Los chips de la pantalla principal de «Mis fletes»: todos, borrador o en ruta. */
export type TripFilter = 'all' | Exclude<TripStatus, 'completed'>

export const tripStatusLabels: Record<TripStatus, string> = {
  draft: 'En borrador',
  in_route: 'En ruta',
  completed: 'Completado',
}

export const tripFilterLabels: Record<TripFilter, string> = {
  all: 'Todos',
  draft: 'En borrador',
  in_route: 'En ruta',
}

/** Los filtros en el orden en que se muestran los chips; Completados vive en su propia pantalla. */
export const tripFilters: readonly TripFilter[] = ['all', 'draft', 'in_route']

type TripStatusInput = Pick<Trip, 'origin' | 'destination' | 'product' | 'finished'>
type TripFilterInput = TripStatusInput

/**
 * Estado coherente del flete: un flete terminado es «Completado»; si sigue abierto, falta origen,
 * destino o producto lo deja en borrador y, con los tres datos, va «En ruta». La hora de llegada
 * se conserva como dato editable, pero por sí sola no vuelve «Completado» a un flete reabierto.
 */
export function tripStatusOf(trip: TripStatusInput): TripStatus {
  if (trip.finished) return 'completed'
  if (trip.origin === '' || trip.destination === '' || trip.product === '') return 'draft'
  return 'in_route'
}

/** Si el flete pertenece al filtro de la pantalla principal; los terminados van aparte. */
export function matchesTripFilter(trip: TripFilterInput, filter: TripFilter): boolean {
  if (filter === 'all') return true
  if (trip.finished) return false
  return tripStatusOf(trip) === filter
}

/** Mensaje del estado vacío de «Mis fletes» cuando el filtro activo no tiene coincidencias. */
export function tripFilterEmptyMessageOf(_filter: TripFilter): string {
  return 'No hay fletes que coincidan con este filtro.'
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

/** Contadores que Inicio necesita: fletes sin terminar y cuántos de ellos son borradores. */
export type TripCounts = {
  total: number
  drafts: number
}

export function tripCountsOf(trips: readonly Trip[]): TripCounts {
  let total = 0
  let drafts = 0
  for (const trip of trips) {
    if (trip.finished) continue
    total += 1
    if (tripStatusOf(trip) === 'draft') drafts += 1
  }
  return { total, drafts }
}
