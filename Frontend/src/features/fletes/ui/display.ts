import type { TripStatus } from '../domain/tripStatus'

/** Clases compartidas del badge del estado derivado del flete. */
export const tripStatusBadgeClass: Record<TripStatus, string> = {
  draft: 'bg-gray-200 text-gray-700',
  in_route: 'bg-blue-50 text-blue-700',
  completed: 'bg-gray-100 text-gray-600',
}

/**
 * Cantidad visible con su sustantivo en singular o plural: `N registros`, `N fletes registrados`.
 * Los sustantivos por defecto son los de los contadores de lista.
 */
export const countLabelOf = (
  count: number,
  singular = 'registro',
  plural = 'registros',
): string => `${count} ${count === 1 ? singular : plural}`
