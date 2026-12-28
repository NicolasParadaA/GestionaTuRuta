import { splitDatedUndated } from './tripOrder'
import type { Trip } from './trip'

/** Máximo de cards (`article`) por página en cada sección de «Mis fletes» (S3). */
export const TRIP_LIST_PAGE_SIZE = 4

const normalizedPageSize = (pageSize: number): number => {
  if (!Number.isFinite(pageSize)) return TRIP_LIST_PAGE_SIZE
  return Math.max(1, Math.trunc(pageSize))
}

const normalizedTotal = (total: number): number => {
  if (!Number.isFinite(total)) return 0
  return Math.max(0, Math.trunc(total))
}

/** Cantidad de páginas para `total` fletes; cero cuando no hay fletes. */
export function tripListPageCountOf(total: number, pageSize = TRIP_LIST_PAGE_SIZE): number {
  const safeTotal = normalizedTotal(total)
  if (safeTotal === 0) return 0
  return Math.ceil(safeTotal / normalizedPageSize(pageSize))
}

/** Ajusta una página 0-based al rango válido; sin fletes devuelve 0. */
export function tripListPageClamped(
  page: number,
  total: number,
  pageSize = TRIP_LIST_PAGE_SIZE,
): number {
  const pageCount = tripListPageCountOf(total, pageSize)
  if (pageCount === 0) return 0
  const wholePage = Number.isFinite(page) ? Math.trunc(page) : 0
  return Math.min(Math.max(0, wholePage), pageCount - 1)
}

/** Fletes de una página 0-based, sin mutar la lista recibida y con máximo `pageSize`. */
export function tripListPageItemsOf<T>(
  items: readonly T[],
  page: number,
  pageSize = TRIP_LIST_PAGE_SIZE,
): T[] {
  const size = normalizedPageSize(pageSize)
  const safePage = tripListPageClamped(page, items.length, size)
  const start = safePage * size
  return items.slice(start, start + size)
}

/** Fechados y sin fecha de una sección ya ordenada, como los entrega `tripListSectionsOf`. */
export type TripListPageInput = {
  dated: readonly Trip[]
  undated: readonly Trip[]
}

export type TripListPage = {
  page: number
  pageCount: number
  total: number
  items: Trip[]
  dated: Trip[]
  undated: Trip[]
}

/**
 * Página de una sección de «Mis fletes»: fechados y sin fecha comparten el cupo de 4 cards por
 * página y el tramo «Fecha por completar» queda al final, sin páginas propias que dupliquen el
 * máximo. No muta la entrada y una página fuera de rango vuelve a la última válida.
 */
export function tripListPageOf(
  section: TripListPageInput,
  requestedPage: number,
  pageSize = TRIP_LIST_PAGE_SIZE,
): TripListPage {
  const size = normalizedPageSize(pageSize)
  const total = section.dated.length + section.undated.length
  const page = tripListPageClamped(requestedPage, total, size)
  const all = [...section.dated, ...section.undated]
  const pageItems = tripListPageItemsOf(all, page, size)
  const { dated, undated } = splitDatedUndated(pageItems)
  return {
    page,
    pageCount: tripListPageCountOf(total, size),
    total,
    items: pageItems,
    dated,
    undated,
  }
}
