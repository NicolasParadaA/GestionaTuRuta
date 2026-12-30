import {
  fuelLoadsForCalculationsOf,
  isCompleteFuelLoad,
  isContentfulFuelLoad,
} from './fuelLoad'
import type { FuelLoad } from './fuelLoad'
import type { Trip } from './trip'

type FuelTrip = Pick<Trip, 'startOdometer' | 'endOdometer'> & {
  fuelLoads: readonly FuelLoad[]
}

/**
 * Rendimiento del viaje en km/L: la distancia recorrida entre los litros de las cargas completas.
 *
 * Excluye las cargas de crédito (Shell/Copec), que no participan de los cálculos del viaje salvo
 * en Utilidad (S6). La distancia sale de los odómetros inicial y final del flete; el odómetro
 * propio de cada carga se guarda tal como se anota y no entra en la fórmula. Devuelve `null`
 * cuando todavía no alcanza para calcularlo —falta un odómetro, no hay cargas completas, los litros
 * suman cero o la distancia no es positiva—, para que la pantalla no invente un rendimiento.
 */
export const fuelEfficiencyOf = (trip: FuelTrip): number | null => {
  const { startOdometer, endOdometer } = trip
  if (startOdometer === null || endOdometer === null) return null

  const distance = endOdometer - startOdometer
  if (distance <= 0) return null

  const completeLoads = fuelLoadsForCalculationsOf(trip.fuelLoads).filter(isCompleteFuelLoad)
  if (completeLoads.length === 0) return null

  const liters = completeLoads.reduce((total, load) => total + (load.liters ?? 0), 0)
  if (liters <= 0) return null

  return distance / liters
}

/**
 * El estado de combustible que la pantalla necesita mostrar, ya sin decidir textos ni formatos.
 *
 * - `without-loads`: ninguna carga computable tiene un dato escrito; la fila vacía del editor no
 *   cuenta y las cargas de crédito quedan fuera de este cálculo (S6).
 * - `incomplete`: hay al menos una carga computable con contenido, pero el km/L no se puede
 *   calcular —falta un odómetro del viaje, no hay cargas completas, los litros suman cero o la
 *   distancia no es positiva—; se avisa la carga incompleta y no se muestra rendimiento.
 * - `calculated`: el km/L se puede calcular; `hasIncompleteLoads` dice si además queda alguna
 *   carga computable con contenido a la que le falta un dato.
 */
export type FuelSummary =
  | { status: 'without-loads' }
  | { status: 'incomplete' }
  | { status: 'calculated'; efficiency: number; hasIncompleteLoads: boolean }

/** Resume las cargas del viaje para el editor y para «Mis fletes», excluyendo créditos. */
export const fuelSummaryOf = (trip: FuelTrip): FuelSummary => {
  const contentfulLoads = fuelLoadsForCalculationsOf(trip.fuelLoads).filter(
    isContentfulFuelLoad,
  )
  if (contentfulLoads.length === 0) return { status: 'without-loads' }

  const efficiency = fuelEfficiencyOf(trip)
  if (efficiency === null) return { status: 'incomplete' }

  return {
    status: 'calculated',
    efficiency,
    hasIncompleteLoads: contentfulLoads.some((load) => !isCompleteFuelLoad(load)),
  }
}
