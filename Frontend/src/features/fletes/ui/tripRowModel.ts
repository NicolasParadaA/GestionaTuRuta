import { formatShortDate } from '../../../shared/lib/date'
import { formatDecimal, formatWeight } from '../../../shared/lib/number'
import type { Expense } from '../domain/expense'
import type { Trip } from '../domain/trip'
import { distanceKmOf } from '../domain/tripMetrics'
import { draftMissingHintOf, tripStatusOf } from '../domain/tripStatus'

/** Fecha corta `DD-MM-YYYY` o «Fecha por completar», y guía o «Guía por completar». */
export const metaOf = (trip: Trip): string => {
  const date = formatShortDate(trip.date) || 'Fecha por completar'
  const guide = trip.guide !== '' ? `Guía ${trip.guide}` : 'Guía por completar'
  return `${date} · ${guide}`
}

/** Recorrido «origen → destino» con marcadores para los extremos que faltan. */
export const routeOf = (trip: Trip): string => {
  const origin = trip.origin !== '' ? trip.origin : 'Origen por completar'
  const destination = trip.destination !== '' ? trip.destination : 'Destino por completar'
  return `${origin} → ${destination}`
}

/** Partes de la descripción: producto, toneladas, km y el aviso de borrador cuando falta algo. */
export const descriptionPartsOf = (trip: Trip, expenses: readonly Expense[]): string[] => {
  const parts: string[] = []
  if (trip.product !== '') parts.push(trip.product)
  if (trip.weight !== null) parts.push(formatWeight(trip.weight))

  const distance = distanceKmOf(trip)
  if (distance !== null) parts.push(`${formatDecimal(distance)} km`)

  if (tripStatusOf(trip) === 'draft') {
    const hint = draftMissingHintOf(trip, expenses)
    if (hint !== null) parts.push(hint)
  }

  return parts
}
