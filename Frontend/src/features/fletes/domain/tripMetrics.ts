import { isContentfulAdvance, type Advance } from './advance'
import { isContentfulExpense, type Expense } from './expense'
import {
  fuelLoadsForCalculationsOf,
  isContentfulFuelLoad,
  type CreditFuelOptions,
  type FuelLoad,
} from './fuelLoad'
import type { Trip } from './trip'

const sumNullable = (values: readonly (number | null)[]): number =>
  values.reduce<number>((total, value) => total + (value ?? 0), 0)

/**
 * Monto total de combustible de las cargas indicadas; por defecto excluye créditos (S6) y un
 * monto sin completar suma cero.
 */
export const fuelTotalOf = (
  fuelLoads: readonly FuelLoad[],
  options: CreditFuelOptions = {},
): number =>
  sumNullable(fuelLoadsForCalculationsOf(fuelLoads, options).map((load) => load.amount))

/** Litros totales de las cargas indicadas; excluye créditos por defecto y los `null` suman cero. */
export const fuelLitersOf = (
  fuelLoads: readonly FuelLoad[],
  options: CreditFuelOptions = {},
): number =>
  sumNullable(fuelLoadsForCalculationsOf(fuelLoads, options).map((load) => load.liters))

/** Cantidad de cargas que participan de un cálculo; excluye créditos por defecto. */
export const fuelLoadCountOf = (
  fuelLoads: readonly FuelLoad[],
  options: CreditFuelOptions = {},
): number =>
  fuelLoadsForCalculationsOf(fuelLoads, options).filter(isContentfulFuelLoad).length

/** Monto total de los abonos indicados; un monto sin completar suma cero. */
export const advanceTotalOf = (advances: readonly Advance[]): number =>
  sumNullable(advances.map((advance) => advance.amount))

/** Monto total de los gastos indicados; un monto sin completar suma cero. */
export const expenseTotalOf = (expenses: readonly Expense[]): number =>
  sumNullable(expenses.map((expense) => expense.amount))

/** Monto total de los gastos que apuntan al flete `tripId` dentro de la lista. */
export const tripExpenseTotalOf = (tripId: string, expenses: readonly Expense[]): number =>
  expenseTotalOf(expenses.filter((expense) => expense.tripId === tripId))

/**
 * Distancia recorrida en km a partir de los odómetros del viaje, o `null` si falta alguno o no es
 * positiva: la pantalla no inventa kilómetros ni muestra un tramo negativo.
 */
export function distanceKmOf(
  trip: Pick<Trip, 'startOdometer' | 'endOdometer'>,
): number | null {
  const { startOdometer, endOdometer } = trip
  if (startOdometer === null || endOdometer === null) return null
  if (!Number.isFinite(startOdometer) || !Number.isFinite(endOdometer)) return null

  const distance = endOdometer - startOdometer
  return distance > 0 ? distance : null
}

/**
 * Si la sección de combustible tiene al menos una carga con contenido. Incluye las de crédito: el
 * editor conserva todas las cargas visibles para editarlas (S6).
 */
export const hasFuelContent = (fuelLoads: readonly FuelLoad[]): boolean =>
  fuelLoads.some(isContentfulFuelLoad)

/** Si la sección de gastos tiene al menos un gasto con contenido. */
export const hasExpensesContent = (expenses: readonly Expense[]): boolean =>
  expenses.some(isContentfulExpense)

/** Si la sección de abonos tiene al menos un abono con contenido. */
export const hasAdvancesContent = (advances: readonly Advance[]): boolean =>
  advances.some(isContentfulAdvance)
