import { isInMonth, normalizeDate } from '../../../shared/lib/date'
import { isContentfulAdvance } from './advance'
import { isContentfulExpense, isExpenseCategory, type Expense } from './expense'
import { expenseEffectiveDateOf } from './expenseOrder'
import { aggregateFuelLitersOf } from './fuelLitersAggregate'
import {
  fuelLoadsForCalculationsOf,
  isContentfulFuelLoad,
  type CreditFuelOptions,
} from './fuelLoad'
import {
  advanceEffectiveDateOf,
  monthlyBalanceOf,
  type MonthlyBalance,
} from './monthlyBalance'
import type { Trip } from './trip'

export { advanceEffectiveDateOf } from './monthlyBalance'

/**
 * Resumen del mes calendario local (S8, S10).
 *
 * Las cargas de combustible se atribuyen a la fecha de entrega de su flete (S10); los gastos, a su
 * fecha efectiva (la propia o la fecha de entrega de su flete). Los abonos usan su fecha propia o,
 * si no la tienen, la fecha de entrega del flete (S11). Un monto sin completar suma cero. Las
 * cargas de crédito (Shell/Copec) quedan excluidas por defecto (S6); las cargas de combustible son
 * el único registro de combustible y los gastos legados de categoría `fuel` no se vuelven a sumar.
 */
export type MonthlySummary = {
  /** Cargas de combustible computables de fletes del mes + gastos del catálogo vigente con fecha efectiva del mes. */
  totalSpent: number
  /** Suma de abonos con fecha efectiva del mes. */
  advancesReceived: number
  /** Litros de las cargas de combustible computables atribuidas al mes. */
  fuelLiters: number
  /** Monto de las cargas de combustible computables atribuidas al mes. */
  fuelAmount: number
  /** Monto de gastos del catálogo vigente (`toll`, `parts`, `food`, `fares`, `other`) del mes. */
  tollAndOtherAmount: number
}

/** Rótulos aprobados para las métricas del resumen mensual. */
export const monthlySummaryLabels = {
  totalSpent: 'Total gastado este mes',
  advancesReceived: 'Abonos recibidos',
  fuel: 'Combustible',
  tollAndOther: 'Gastos por categoría',
} as const

/** Resumen mensual con el desglose de saldo cuando el llamador lo solicita. */
export type MonthlySummaryWithBalance = MonthlySummary & {
  balance: MonthlyBalance
}

/** Opciones de `monthlySummaryOf`; por defecto excluye créditos y conserva el resumen de siempre. */
export type MonthlySummaryOptions = CreditFuelOptions & {
  includeBalance?: boolean
}

/**
 * Calcula el resumen del mes calendario local de `referenceDate` (hoy por defecto): total gastado,
 * abonos recibidos, litros y monto de combustible, y monto de gastos por categoría.
 */
export function monthlySummaryOf(
  trips: readonly Trip[],
  expenses: readonly Expense[],
  referenceDate?: Date,
  options?: MonthlySummaryOptions & { includeBalance?: false },
): MonthlySummary
export function monthlySummaryOf(
  trips: readonly Trip[],
  expenses: readonly Expense[],
  referenceDate: Date | undefined,
  options: MonthlySummaryOptions & { includeBalance: true },
): MonthlySummaryWithBalance
export function monthlySummaryOf(
  trips: readonly Trip[],
  expenses: readonly Expense[],
  referenceDate: Date = new Date(),
  options: MonthlySummaryOptions = {},
): MonthlySummary | MonthlySummaryWithBalance {
  let fuelLoadsAmount = 0
  let advancesReceived = 0
  const includeCreditFuel = options.includeCreditFuel === true

  for (const trip of trips) {
    const deliveryDate = normalizeDate(trip.deliveryDate ?? '')
    if (isInMonth(deliveryDate, referenceDate)) {
      for (const load of fuelLoadsForCalculationsOf(trip.fuelLoads, { includeCreditFuel })) {
        if (!isContentfulFuelLoad(load)) continue
        fuelLoadsAmount += load.amount ?? 0
      }
    }

    for (const advance of trip.advances) {
      if (!isContentfulAdvance(advance)) continue
      if (isInMonth(advanceEffectiveDateOf(advance, trip), referenceDate)) {
        advancesReceived += advance.amount ?? 0
      }
    }
  }

  let tollAndOtherAmount = 0
  const activeTripIds = new Set(trips.map((trip) => trip.id))

  for (const expense of expenses) {
    if (!isContentfulExpense(expense) || !isExpenseCategory(expense.category)) continue
    const tripId: string | null = expense.tripId
    if (tripId === null || !activeTripIds.has(tripId)) continue
    if (!isInMonth(expenseEffectiveDateOf(expense, trips), referenceDate)) continue

    tollAndOtherAmount += expense.amount ?? 0
  }

  const fuelAmount = fuelLoadsAmount

  const summary: MonthlySummary = {
    totalSpent: fuelAmount + tollAndOtherAmount,
    advancesReceived,
    fuelLiters: aggregateFuelLitersOf(trips, { referenceDate, includeCreditFuel }),
    fuelAmount,
    tollAndOtherAmount,
  }

  return options.includeBalance
    ? { ...summary, balance: monthlyBalanceOf(trips, expenses, referenceDate) }
    : summary
}
