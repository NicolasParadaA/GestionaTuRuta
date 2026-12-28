import { isDateOnly } from '../../../shared/lib/date'
import {
  hasFuelPaymentMethod,
  isContentfulFuelLoad,
  missingFuelDataWarning,
  missingFuelPaymentMethodLabel,
  type FuelLoad,
} from './fuelLoad'
import { hasFreightValue } from './freightProfit'
import type { Trip } from './trip'

/** Texto exacto con el que se muestra un dato obligatorio que falta (S6/S15). */
export const missingFieldValue = missingFuelPaymentMethodLabel

/** Campos obligatorios que un flete puede tener pendientes; las tareas siguientes suman más. */
export type MissingTripFieldKey =
  | 'freightValue'
  | 'deliveryDate'
  | `fuelMethod:${string}`
  | `fuelWarning:${string}`

export type MissingTripField = {
  key: MissingTripFieldKey
  label: string
  value: string
}

type TripAlertInput = Pick<Trip, 'deliveryDate'> & {
  freightValue?: number | null | undefined
  fuelLoads?: readonly FuelLoad[] | undefined
}

/** Si el flete tiene una fecha de entrega real `YYYY-MM-DD`. */
export function hasDeliveryDate(
  trip: TripAlertInput,
): trip is TripAlertInput & { deliveryDate: string } {
  return typeof trip.deliveryDate === 'string' && isDateOnly(trip.deliveryDate)
}

/** Datos obligatorios faltantes de un registro existente, en el orden de los campos. */
export function missingTripFieldsOf(trip: TripAlertInput): MissingTripField[] {
  const missing: MissingTripField[] = []
  if (!hasFreightValue(trip.freightValue)) {
    missing.push({
      key: 'freightValue',
      label: 'Valor del flete',
      value: missingFieldValue,
    })
  }
  if (!hasDeliveryDate(trip)) {
    missing.push({
      key: 'deliveryDate',
      label: 'Fecha de entrega',
      value: missingFieldValue,
    })
  }
  const loads = trip.fuelLoads ?? []
  for (const load of loads) {
    if (!isContentfulFuelLoad(load) || hasFuelPaymentMethod(load)) continue
    missing.push({
      key: `fuelMethod:${load.id}`,
      label: 'Método de pago',
      value: missingFieldValue,
    })
  }
  return missing
}

/** Avisos de cargas históricas o migradas a las que les faltan datos numéricos. */
export function tripWarningsOf(trip: Pick<Trip, 'fuelLoads'>): MissingTripField[] {
  const warnings: MissingTripField[] = []
  for (const load of trip.fuelLoads) {
    if (!isContentfulFuelLoad(load)) continue
    if (
      load.odometer !== null &&
      load.liters !== null &&
      load.amount !== null
    ) {
      continue
    }
    warnings.push({
      key: `fuelWarning:${load.id}`,
      label: 'Combustible',
      value: missingFuelDataWarning,
    })
  }
  return warnings
}

/** Un flete solo puede terminar cuando no le falta ningún dato obligatorio (S6/S8/S15). */
export function canFinishTrip(trip: TripAlertInput): boolean {
  return missingTripFieldsOf(trip).length === 0
}
