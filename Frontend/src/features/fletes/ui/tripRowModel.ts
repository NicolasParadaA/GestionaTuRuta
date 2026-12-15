import { formatDate } from '../../../lib/date'
import { formatDecimal } from '../../../lib/number'
import type { Trip } from '../domain/trip'

/** Guía y fecha del flete, en una sola línea, con las partes que sí existen. */
export const headingOf = (trip: Trip): string => {
  const parts: string[] = []
  if (trip.guide !== '') parts.push(`Guía ${trip.guide}`)
  const date = trip.date === '' ? '' : formatDate(trip.date)
  if (date !== '') parts.push(date)
  return parts.join(' · ')
}

/** Recorrido «origen → destino»; si falta un extremo se muestra el que existe, sin flecha. */
export const routeOf = (trip: Trip): string => {
  if (trip.origin !== '' && trip.destination !== '') return `${trip.origin} → ${trip.destination}`
  if (trip.origin !== '') return trip.origin
  return trip.destination
}

/**
 * Con qué se nombra el flete en el enlace: el recorrido si lo tiene, o lo que la fila sí sepa de
 * él. Un flete sin ningún dato igual se puede abrir, y su enlace lo dice sin inventar texto.
 */
export const linkNameOf = (trip: Trip): string => {
  const route = routeOf(trip)
  if (route !== '') return route
  const heading = headingOf(trip)
  return heading !== '' ? heading : 'sin datos'
}

/** Un dato del flete con su rótulo, tal como el artboard lo presenta bajo el recorrido. */
type Fact = { label: string; value: string }

/** Los datos del artboard que solo aparecen cuando tienen valor: sin kilos no hay «Kilos». */
export const factsOf = (trip: Trip): Fact[] => {
  const facts: Fact[] = [
    { label: 'Producto', value: trip.product },
    { label: 'Kilos', value: trip.weight === null ? '' : `${formatDecimal(trip.weight)} kg` },
    { label: 'Hora de salida', value: trip.departure },
    { label: 'Hora de llegada', value: trip.arrival },
  ]
  return facts.filter((fact) => fact.value !== '')
}
