import { isContentfulAdvance, type Advance } from './advance'
import { isContentfulExpense, type Expense } from './expense'
import { isContentfulFuelLoad, type FuelLoad } from './fuelLoad'
import type { Trip } from './trip'

const sumNullable = (values: readonly (number | null)[]): number =>
  values.reduce<number>((total, value) => total + (value ?? 0), 0)

/** Monto total de combustible de las cargas indicadas; un monto sin completar suma cero. */
export const fuelTotalOf = (fuelLoads: readonly FuelLoad[]): number =>
  sumNullable(fuelLoads.map((load) => load.amount))

/** Litros totales de las cargas indicadas; unos litros sin completar suman cero. */
export const fuelLitersOf = (fuelLoads: readonly FuelLoad[]): number =>
  sumNullable(fuelLoads.map((load) => load.liters))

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

/** Si la sección de combustible tiene al menos una carga con contenido. */
export const hasFuelContent = (fuelLoads: readonly FuelLoad[]): boolean =>
  fuelLoads.some(isContentfulFuelLoad)

/** Si la sección de gastos tiene al menos un gasto con contenido. */
export const hasExpensesContent = (expenses: readonly Expense[]): boolean =>
  expenses.some(isContentfulExpense)

/** Si la sección de abonos tiene al menos un abono con contenido. */
export const hasAdvancesContent = (advances: readonly Advance[]): boolean =>
  advances.some(isContentfulAdvance)
