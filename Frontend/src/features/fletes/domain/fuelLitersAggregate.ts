import { isInMonth } from '../../../shared/lib/date'
import type { FuelLoad } from './fuelLoad'
import type { Trip } from './trip'
import { fuelLitersOf } from './tripMetrics'

/**
 * Filtro de los litros agregados de «Mis gastos». Recibe la carga y su flete para que los filtros
 * de fecha, texto o método decidan por carga; `true` la incluye en el total.
 */
export type FuelLitersFilter = (load: FuelLoad, trip: Trip) => boolean

export type AggregateFuelLitersOptions = {
  /** Filtros activos; si existe, el total abarca todos los fletes que cumplan, sin límite de mes. */
  filter?: FuelLitersFilter
  /** Fecha local de referencia para el mes por defecto; hoy por defecto. */
  referenceDate?: Date
}

/**
 * Litros totales de cargas de combustible para el agregado de «Mis gastos».
 *
 * Sin filtros activos suma sólo los fletes cuya fecha de entrega cae en el mes calendario de
 * `referenceDate` (el mes actual por defecto), tal como pide S10; un flete sin fecha de entrega
 * queda en «Sin fecha». Con filtros activos recorre los fletes y suma las cargas que el filtro
 * acepta. Devuelve la suma cruda —sin redondear, con los `null` como cero— para que el redondeo
 * ocurra una sola vez al mostrar con `formatAggregateLiters`.
 */
export function aggregateFuelLitersOf(
  trips: readonly Trip[],
  options: AggregateFuelLitersOptions = {},
): number {
  const { filter, referenceDate = new Date() } = options

  let total = 0
  for (const trip of trips) {
    if (filter === undefined && !isInMonth(trip.deliveryDate ?? '', referenceDate)) continue
    const loads =
      filter === undefined
        ? trip.fuelLoads
        : trip.fuelLoads.filter((load) => filter(load, trip))
    total += fuelLitersOf(loads)
  }
  return total
}
