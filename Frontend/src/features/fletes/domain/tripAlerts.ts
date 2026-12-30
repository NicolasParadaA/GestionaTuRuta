import { isDateOnly } from '../../../shared/lib/date'
import {
  duplicateFuelGuideLabel,
  duplicateFuelGuideLoadIdsOf,
  hasFuelPaymentMethod,
  invalidFuelDateLabel,
  invalidFuelGuideLabel,
  isContentfulFuelLoad,
  isValidFuelDate,
  isValidFuelGuide,
  missingFuelCreditFieldLabel,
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
  | `fuelDate:${string}`
  | `fuelGuide:${string}`
  | `fuelGuideDuplicate:${string}`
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

const fuelDateAlertValueOf = (value: string): string =>
  (value ?? '').trim() === '' ? missingFuelCreditFieldLabel : invalidFuelDateLabel

const fuelGuideAlertValueOf = (value: string): string => {
  const guide = (value ?? '').trim()
  if (guide === '') return missingFuelCreditFieldLabel
  return invalidFuelGuideLabel
}

/**
 * Datos obligatorios faltantes de un registro existente, en el orden de los campos.
 * Las cargas con contenido exigen método, fecha de carga real no futura y número de guía de 1-40
 * caracteres único dentro del flete (S4/S8); los históricos sin datos se reportan para regularizar.
 */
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
  const duplicateIds = new Set(duplicateFuelGuideLoadIdsOf(loads))
  for (const load of loads) {
    if (!isContentfulFuelLoad(load)) continue
    if (!hasFuelPaymentMethod(load)) {
      missing.push({
        key: `fuelMethod:${load.id}`,
        label: 'Método de pago',
        value: missingFieldValue,
      })
    }
    if (!isValidFuelDate(load.fuelDate ?? '')) {
      missing.push({
        key: `fuelDate:${load.id}`,
        label: 'Fecha de carga',
        value: fuelDateAlertValueOf(load.fuelDate ?? ''),
      })
    }
    if (!isValidFuelGuide(load.fuelGuide ?? '')) {
      missing.push({
        key: `fuelGuide:${load.id}`,
        label: 'Número de guía',
        value: fuelGuideAlertValueOf(load.fuelGuide ?? ''),
      })
    }
    if (duplicateIds.has(load.id)) {
      missing.push({
        key: `fuelGuideDuplicate:${load.id}`,
        label: 'Número de guía',
        value: duplicateFuelGuideLabel,
      })
    }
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
