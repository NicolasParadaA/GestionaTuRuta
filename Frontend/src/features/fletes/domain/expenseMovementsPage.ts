import type { Movement } from './movements'
import {
  tripListPageClamped,
  tripListPageCountOf,
  tripListPageItemsOf,
} from './tripListPagination'

/** Máximo de movimientos visibles por página en «Movimientos registrados» en móvil. */
export const EXPENSE_MOVEMENTS_PAGE_SIZE = 4

/** En escritorio la columna tiene más alto disponible y completa 6 filas sin generar scroll. */
export const EXPENSE_MOVEMENTS_DESKTOP_PAGE_SIZE = 6

export const expenseMovementsPageSizeOf = (isDesktop: boolean): number =>
  isDesktop ? EXPENSE_MOVEMENTS_DESKTOP_PAGE_SIZE : EXPENSE_MOVEMENTS_PAGE_SIZE

export type ExpenseMovementsPage = {
  page: number
  pageCount: number
  total: number
  pageSize: number
  items: Movement[]
}

/**
 * Página 0-based de «Movimientos registrados»: reutiliza los helpers genéricos de paginación de
 * «Mis fletes» con el cupo recibido (4 móvil, 6 escritorio). No muta la lista y una página fuera
 * de rango se ajusta a la última válida (o a 0 si no hay movimientos).
 */
export function expenseMovementsPageOf(
  movements: readonly Movement[],
  requestedPage: number,
  pageSize = EXPENSE_MOVEMENTS_PAGE_SIZE,
): ExpenseMovementsPage {
  const total = movements.length
  const safePageSize = Number.isFinite(pageSize)
    ? Math.max(1, Math.trunc(pageSize))
    : EXPENSE_MOVEMENTS_PAGE_SIZE
  const page = tripListPageClamped(requestedPage, total, safePageSize)
  return {
    page,
    pageCount: tripListPageCountOf(total, safePageSize),
    total,
    pageSize: safePageSize,
    items: tripListPageItemsOf(movements, page, safePageSize),
  }
}
