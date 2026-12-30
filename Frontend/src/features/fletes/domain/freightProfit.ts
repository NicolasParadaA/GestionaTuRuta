import { isInMonth } from '../../../shared/lib/date'
import { parseDecimal } from '../../../shared/lib/number'
import { isContentfulExpense, isExpenseCategory, type Expense } from './expense'
import {
  fuelLoadsForCalculationsOf,
  type CreditFuelOptions,
  type FuelLoad,
} from './fuelLoad'
import type { Trip } from './trip'

/** Porcentajes CLP del desglose del flete (S9). */
export const RAMPLA_RENT_PERCENT = 13
export const COMMISSION_PERCENT = 10

/** Rótulos exactos visibles del apartado de ganancia del flete. */
export const freightProfitLabels = {
  freightValue: 'Valor del flete',
  ramplaRent: 'Arriendo de rampla (13%)',
  commission: 'Comisión (10%)',
  result: 'Resultado',
  utility: 'Utilidad',
} as const

/** Texto exacto del campo cuando todavía no tiene valor. */
export const freightValuePrompt = 'Ingrese valor del flete'

/** Un flete con valor del flete positivo y finito participa de los totales. */
export function hasFreightValue(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
}

export type FreightProfit = {
  freightValue: number
  ramplaRent: number
  commission: number
  result: number
}

/**
 * Desglose CLP del valor del flete (S9): primero se resta el 13% de arriendo de rampla y sobre lo
 * que queda se calcula el 10% de comisión del conductor. Ambos porcentajes redondean al peso.
 */
export function freightProfitOf(freightValue: number | null | undefined): FreightProfit | null {
  if (!hasFreightValue(freightValue)) return null
  const ramplaRent = Math.round((freightValue * RAMPLA_RENT_PERCENT) / 100)
  const base = freightValue - ramplaRent
  const commission = Math.round((base * COMMISSION_PERCENT) / 100)
  const result = base - commission
  return { freightValue, ramplaRent, commission, result }
}

/**
 * Gastos reales de un flete: sus cargas de combustible más sus gastos no combustibles del mismo
 * viaje. Por defecto excluye las cargas de crédito (Shell/Copec); solo Utilidad pide
 * `includeCreditFuel: true` (S6). Los gastos legados de categoría `fuel` se ignoran porque la
 * carga ya los representa.
 */
export function realExpensesOf(
  tripId: string,
  fuelLoads: readonly FuelLoad[],
  expenses: readonly Expense[],
  options: CreditFuelOptions = {},
): number {
  let total = 0
  for (const load of fuelLoadsForCalculationsOf(fuelLoads, options)) total += load.amount ?? 0
  for (const expense of expenses) {
    if (expense.tripId !== tripId) continue
    if (!isContentfulExpense(expense) || !isExpenseCategory(expense.category)) continue
    total += expense.amount ?? 0
  }
  return total
}

/** Gastos reales de un flete guardado (cargas del flete + gastos del viaje), sin créditos por defecto. */
export function tripRealExpensesOf(
  trip: Pick<Trip, 'id' | 'fuelLoads'>,
  expenses: readonly Expense[],
  options: CreditFuelOptions = {},
): number {
  return realExpensesOf(trip.id, trip.fuelLoads, expenses, options)
}

/**
 * Utilidad del flete (S9): resultado del desglose menos sus gastos reales. Los abonos no se
 * restan de la utilidad; un flete sin valor del flete devuelve `null` y queda excluido de totales.
 * Por defecto excluye cargas de crédito; la pantalla Utilidad usa `realExpensesOf` con la opción
 * explícita para incluirlas.
 */
export function tripUtilityOf(
  trip: Pick<Trip, 'id' | 'fuelLoads' | 'freightValue'>,
  expenses: readonly Expense[],
  options: CreditFuelOptions = {},
): number | null {
  const profit = freightProfitOf(trip.freightValue)
  if (profit === null) return null
  return profit.result - tripRealExpensesOf(trip, expenses, options)
}

export type MonthlyProfitBar = {
  tripId: string
  label: string
  utility: number
}

export type MonthlyProfitChart = {
  bars: MonthlyProfitBar[]
  total: number
  missingFreightTrips: number
}

export const tripRouteLabelOf = (trip: Pick<Trip, 'origin' | 'destination'>): string => {
  if (trip.origin !== '' && trip.destination !== '') return `${trip.origin} → ${trip.destination}`
  if (trip.origin !== '') return trip.origin
  if (trip.destination !== '') return trip.destination
  return 'Flete sin ruta'
}

/**
 * Datos de la gráfica de ganancia de Inicio (S9): barras por flete del mes según la fecha de
 * entrega y total acumulado del mes. Excluye cargas de crédito a través de `tripUtilityOf`. Los
 * fletes sin fecha de entrega no entran al mes; los que están en el mes pero no tienen valor del
 * flete se excluyen de las barras y del total.
 */
export function monthlyProfitChartOf(
  trips: readonly Trip[],
  expenses: readonly Expense[],
  referenceDate: Date = new Date(),
): MonthlyProfitChart {
  const bars: MonthlyProfitBar[] = []
  let missingFreightTrips = 0

  for (const trip of trips) {
    if (trip.deliveryDate === null || !isInMonth(trip.deliveryDate, referenceDate)) continue
    const utility = tripUtilityOf(trip, expenses)
    if (utility === null) {
      missingFreightTrips += 1
      continue
    }
    bars.push({ tripId: trip.id, label: tripRouteLabelOf(trip), utility })
  }

  const total = bars.reduce((sum, bar) => sum + bar.utility, 0)
  return { bars, total, missingFreightTrips }
}

/** Lectura del campo «Valor del flete» del editor, clasificada sin adivinar valores. */
export type FreightValueReading =
  | { status: 'empty' }
  | { status: 'valid'; value: number }
  | { status: 'invalid' }
  | { status: 'negative' }

/** Lee un monto CLP escrito por el chofer con la regla es-CL de `parseDecimal`. */
export function readFreightValueInput(value: string): FreightValueReading {
  const typed = value.trim()
  if (typed === '') return { status: 'empty' }

  const parsed = parseDecimal(typed)
  if (parsed === null || !Number.isFinite(parsed)) return { status: 'invalid' }
  if (parsed < 0 || Object.is(parsed, -0)) return { status: 'negative' }

  return { status: 'valid', value: parsed }
}

/** Valor guardado a partir del texto del editor; solo un número no negativo válido se guarda. */
export function freightValueOfInput(value: string): number | null {
  const reading = readFreightValueInput(value)
  return reading.status === 'valid' ? reading.value : null
}

export {
  formatGroupedIntegerInput as formatFreightValueInput,
  formatGroupedIntegerInputWithCaret as formatFreightValueInputWithCaret,
  type GroupedIntegerFormattedInput as FreightValueFormattedInput,
} from './groupedInteger'
