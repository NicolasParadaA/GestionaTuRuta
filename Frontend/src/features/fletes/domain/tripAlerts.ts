import { isDateOnly } from '../../../shared/lib/date'
import type { Trip } from './trip'

/** Texto exacto con el que se muestra un dato obligatorio que falta (S6/S15). */
export const missingFieldValue = 'Falta especificar'

/** Campos obligatorios que un flete puede tener pendientes; las tareas siguientes suman más. */
export type MissingTripFieldKey = 'deliveryDate'

export type MissingTripField = {
  key: MissingTripFieldKey
  label: string
  value: string
}

type TripAlertInput = Pick<Trip, 'deliveryDate'>

/** Si el flete tiene una fecha de entrega real `YYYY-MM-DD`. */
export function hasDeliveryDate(
  trip: TripAlertInput,
): trip is TripAlertInput & { deliveryDate: string } {
  return typeof trip.deliveryDate === 'string' && isDateOnly(trip.deliveryDate)
}

/** Datos obligatorios faltantes de un registro existente, en el orden de los campos. */
export function missingTripFieldsOf(trip: TripAlertInput): MissingTripField[] {
  const missing: MissingTripField[] = []
  if (!hasDeliveryDate(trip)) {
    missing.push({
      key: 'deliveryDate',
      label: 'Fecha de entrega',
      value: missingFieldValue,
    })
  }
  return missing
}

/** Un flete solo puede terminar cuando no le falta ningún dato obligatorio (S6/S15). */
export function canFinishTrip(trip: TripAlertInput): boolean {
  return missingTripFieldsOf(trip).length === 0
}
