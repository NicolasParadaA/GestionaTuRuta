import { normalizeDate } from '../../../shared/lib/date'
import { tripRouteLabelOf } from './freightProfit'
import {
  fuelPaymentMethodLabels,
  isCreditFuelLoad,
  type FuelPaymentMethod,
} from './fuelLoad'
import {
  tripListPageClamped,
  tripListPageCountOf,
  tripListPageItemsOf,
} from './tripListPagination'
import type { Trip } from './trip'

/** Máximo de créditos visibles por página, consistente con el resto de listas móviles. */
export const CREDITS_PAGE_SIZE = 4

/** Filtro de estado de la pantalla Créditos. */
export type CreditStatusFilter = 'all' | 'pending' | 'paid'

export const creditStatusFilters: readonly CreditStatusFilter[] = ['all', 'pending', 'paid']

export const creditStatusFilterLabels: Record<CreditStatusFilter, string> = {
  all: 'Todos',
  pending: 'Pendiente',
  paid: 'Pagado',
}

export const creditSummaryLabels = {
  total: 'Total general',
  pending: 'Pendiente',
  paid: 'Pagado',
} as const

/** Una carga de combustible de crédito de un flete activo, lista para la pantalla Créditos. */
export type CreditEntry = {
  /** Identidad estable de la fila, con prefijo para no chocar con otros registros. */
  id: string
  tripId: string
  /** Ruta visible del flete; «Flete sin ruta» si le faltan ambos extremos. */
  route: string
  /** Guía del flete, usada también para la búsqueda por flete. */
  tripGuide: string
  loadId: string
  /** Fecha de carga normalizada `YYYY-MM-DD`, o `''` en históricos sin fecha. */
  fuelDate: string
  /** Número de guía de la carga recortado, o `''` si falta. */
  fuelGuide: string
  paymentMethod: 'shell' | 'copec'
  /** Etiqueta visible del método: «Shell (crédito)» o «Copec (crédito)». */
  methodLabel: string
  amount: number | null
  /** `true` cuando el monto aún no se completó; en totales cuenta como cero. */
  missingAmount: boolean
  paid: boolean
  paidAt: string | null
}

/** Totales de créditos: el general, el desglose pendiente/pagado y montos faltantes. */
export type CreditSummary = {
  total: number
  pending: number
  paid: number
  missingAmountCount: number
}

/** Filtros combinables de la pantalla Créditos: estado y búsqueda por guía o flete. */
export type CreditFilters = {
  status: CreditStatusFilter
  query: string
}

export const defaultCreditFilters = (): CreditFilters => ({ status: 'all', query: '' })

type CreditTrip = Pick<Trip, 'id' | 'guide' | 'origin' | 'destination' | 'fuelLoads'>

/**
 * Créditos de los fletes activos: cargas con método Shell o Copec, ordenadas por fecha de carga
 * más reciente y con las sin fecha al final. Recibe solo los fletes activos —los de la papelera
 * no están en la lista y por eso no aparecen ni cuentan— y conserva las cargas aunque el flete
 * esté terminado. El estado Pagado se conserva tal cual en la carga (S9/S10).
 */
export function creditsOf(trips: readonly CreditTrip[]): CreditEntry[] {
  const dated: CreditEntry[] = []
  const undated: CreditEntry[] = []

  for (const trip of trips) {
    const route = tripRouteLabelOf(trip)
    for (const load of trip.fuelLoads) {
      if (!isCreditFuelLoad(load)) continue
      const method = load.paymentMethod as Extract<FuelPaymentMethod, 'shell' | 'copec'>
      const fuelDate = normalizeDate(load.fuelDate ?? '')
      const entry: CreditEntry = {
        id: `credit:${trip.id}:${load.id}`,
        tripId: trip.id,
        route,
        tripGuide: trip.guide,
        loadId: load.id,
        fuelDate,
        fuelGuide: (load.fuelGuide ?? '').trim(),
        paymentMethod: method,
        methodLabel: fuelPaymentMethodLabels[method],
        amount: load.amount,
        missingAmount: load.amount === null,
        paid: load.creditPaid === true,
        paidAt: load.creditPaidAt ?? null,
      }
      if (fuelDate === '') undated.push(entry)
      else dated.push(entry)
    }
  }

  dated.sort((left, right) => {
    if (left.fuelDate === right.fuelDate) return 0
    return left.fuelDate < right.fuelDate ? 1 : -1
  })

  return [...dated, ...undated]
}

/** Totales de una lista de créditos; los montos `null` suman cero y se informan aparte. */
export function creditSummaryOf(entries: readonly CreditEntry[]): CreditSummary {
  let total = 0
  let pending = 0
  let paid = 0
  let missingAmountCount = 0

  for (const entry of entries) {
    const amount = entry.amount ?? 0
    if (entry.amount === null) missingAmountCount += 1
    total += amount
    if (entry.paid) paid += amount
    else pending += amount
  }

  return { total, pending, paid, missingAmountCount }
}

const searchTextOf = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()

/** Si el crédito pasa el filtro de estado y la búsqueda por guía o flete (ruta/guía/id). */
export function matchesCreditFilters(entry: CreditEntry, filters: CreditFilters): boolean {
  if (filters.status === 'pending' && entry.paid) return false
  if (filters.status === 'paid' && !entry.paid) return false

  const query = searchTextOf(filters.query.trim())
  if (query === '') return true
  const haystack = searchTextOf(
    `${entry.fuelGuide} ${entry.tripGuide} ${entry.route} ${entry.tripId}`,
  )
  return haystack.includes(query)
}

/** Filtra créditos por estado y búsqueda sin mutar la lista recibida. */
export function filterCredits(
  entries: readonly CreditEntry[],
  filters: CreditFilters,
): CreditEntry[] {
  return entries.filter((entry) => matchesCreditFilters(entry, filters))
}

export type CreditsPage = {
  page: number
  pageCount: number
  total: number
  pageSize: number
  items: CreditEntry[]
}

/** Página 0-based de créditos; reutiliza la paginación genérica con cupo 4 por defecto. */
export function creditsPageOf(
  entries: readonly CreditEntry[],
  requestedPage: number,
  pageSize: number = CREDITS_PAGE_SIZE,
): CreditsPage {
  const total = entries.length
  const safePageSize = Number.isFinite(pageSize)
    ? Math.max(1, Math.trunc(pageSize))
    : CREDITS_PAGE_SIZE
  const page = tripListPageClamped(requestedPage, total, safePageSize)
  return {
    page,
    pageCount: tripListPageCountOf(total, safePageSize),
    total,
    pageSize: safePageSize,
    items: tripListPageItemsOf(entries, page, safePageSize),
  }
}
