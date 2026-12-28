import type { Advance } from './advance'
import { effectiveDateOf, isInMonth, normalizeDate } from '../../../shared/lib/date'
import type { Expense } from './expense'
import { expenseEffectiveDateOf } from './expenseOrder'
import { aggregateFuelLitersOf } from './fuelLitersAggregate'
import type { Trip } from './trip'

/**
 * Resumen del mes calendario local (S8, S10).
 *
 * Las cargas de combustible se atribuyen a la fecha de entrega de su flete (S10); los gastos, a su
 * fecha efectiva (la propia o la fecha de entrega de su flete). Los abonos usan su fecha propia o,
 * si no la tienen, la fecha de inicio del viaje. Un monto sin completar suma cero. Las cargas son
 * el único registro de combustible: los gastos legados de categoría `fuel` no se vuelven a sumar.
 */
export type MonthlySummary = {
  /** Cargas de combustible de fletes del mes + gastos `toll`/`other` con fecha efectiva del mes. */
  totalSpent: number
  /** Suma de abonos con fecha efectiva del mes. */
  advancesReceived: number
  /** Litros de las cargas de combustible atribuidas al mes. */
  fuelLiters: number
  /** Monto de las cargas de combustible atribuidas al mes. */
  fuelAmount: number
  /** Monto de gastos de categorías `toll` y `other` del mes. */
  tollAndOtherAmount: number
}

/** Rótulos aprobados para las métricas del resumen mensual. */
export const monthlySummaryLabels = {
  totalSpent: 'Total gastado este mes',
  advancesReceived: 'Abonos recibidos',
  fuel: 'Combustible',
  tollAndOther: 'Peajes y otros',
} as const

/** Fecha efectiva de un abono: la propia normalizada o, si falta, la fecha de inicio del flete. */
export const advanceEffectiveDateOf = (advance: Advance, trip: Trip): string =>
  effectiveDateOf(advance.date, trip.date)

/**
 * Calcula el resumen del mes calendario local de `referenceDate` (hoy por defecto): total gastado,
 * abonos recibidos, litros y monto de combustible, y monto de peajes y otros gastos.
 */
export function monthlySummaryOf(
  trips: readonly Trip[],
  expenses: readonly Expense[],
  referenceDate: Date = new Date(),
): MonthlySummary {
  let fuelLoadsAmount = 0
  let advancesReceived = 0

  for (const trip of trips) {
    const deliveryDate = normalizeDate(trip.deliveryDate ?? '')
    if (isInMonth(deliveryDate, referenceDate)) {
      for (const load of trip.fuelLoads) {
        fuelLoadsAmount += load.amount ?? 0
      }
    }

    for (const advance of trip.advances) {
      if (isInMonth(advanceEffectiveDateOf(advance, trip), referenceDate)) {
        advancesReceived += advance.amount ?? 0
      }
    }
  }

  let tollAndOtherAmount = 0
  const activeTripIds = new Set(trips.map((trip) => trip.id))

  for (const expense of expenses) {
    if (expense.category !== 'toll' && expense.category !== 'other') continue
    const tripId: string | null = expense.tripId
    if (tripId === null || !activeTripIds.has(tripId)) continue
    if (!isInMonth(expenseEffectiveDateOf(expense, trips), referenceDate)) continue

    tollAndOtherAmount += expense.amount ?? 0
  }

  const fuelAmount = fuelLoadsAmount

  return {
    totalSpent: fuelAmount + tollAndOtherAmount,
    advancesReceived,
    fuelLiters: aggregateFuelLitersOf(trips, { referenceDate }),
    fuelAmount,
    tollAndOtherAmount,
  }
}
