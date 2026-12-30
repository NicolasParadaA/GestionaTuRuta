import { normalizeDate } from '../../../shared/lib/date'
import type { Expense } from './expense'
import { freightProfitOf, realExpensesOf, tripRouteLabelOf } from './freightProfit'
import type { Trip } from './trip'

/** Rótulos visibles de la sección «Utilidad» (S13). */
export const utilityLabels = {
  title: 'Utilidad',
  month: 'Mes',
  summary: 'Resumen de utilidad',
  freightTotal: 'Valor de fletes',
  ramplaRentTotal: 'Arriendo de rampla',
  commissionTotal: 'Comisión',
  realExpensesTotal: 'Gastos reales',
  utility: 'Utilidad',
  detail: 'Detalle por flete',
  sinFecha: 'Sin fecha',
  emptyMonth: 'No hay fletes entregados en este mes',
  pendingNote: 'Los fletes sin valor del flete quedan pendientes y fuera de los totales.',
  sinFechaNote: 'Los fletes sin fecha de entrega quedan fuera de los totales mensuales.',
  freightValue: 'Valor del flete',
  ramplaRent: 'Arriendo de rampla (13%)',
  commission: 'Comisión (10%)',
  realExpenses: 'Gastos reales',
  missingFreight: 'Falta especificar',
} as const

/** Desglose de un flete dentro de la sección Utilidad, con sus gastos reales del viaje. */
export type UtilityTrip = {
  tripId: string
  label: string
  /** Fecha de entrega normalizada `YYYY-MM-DD`, o `''` si el flete queda en `Sin fecha`. */
  deliveryDate: string
  freightValue: number | null
  ramplaRent: number | null
  commission: number | null
  result: number | null
  realExpenses: number
  utility: number | null
  /** `true` cuando falta un valor del flete positivo: queda fuera de los totales. */
  pending: boolean
}

/** Totales del mes seleccionado; nunca incluyen fletes pendientes ni fletes sin fecha. */
export type UtilityMonthSummary = {
  freightTotal: number
  ramplaRentTotal: number
  commissionTotal: number
  realExpensesTotal: number
  utilityTotal: number
}

export type UtilityReport = {
  monthKey: string
  /** Fletes con fecha de entrega en el mes seleccionado, incluidos los pendientes. */
  trips: UtilityTrip[]
  summary: UtilityMonthSummary
  /** Fletes sin fecha de entrega válida; quedan siempre fuera de los totales mensuales. */
  undatedTrips: UtilityTrip[]
}

const detailOf = (trip: Trip, expenses: readonly Expense[]): UtilityTrip => {
  // Utilidad es la única pantalla que suma las cargas de crédito (Shell/Copec) como gasto real.
  const realExpenses = realExpensesOf(trip.id, trip.fuelLoads, expenses, {
    includeCreditFuel: true,
  })
  const deliveryDate = normalizeDate(trip.deliveryDate ?? '')
  const profit = freightProfitOf(trip.freightValue)

  if (profit === null) {
    return {
      tripId: trip.id,
      label: tripRouteLabelOf(trip),
      deliveryDate,
      freightValue: null,
      ramplaRent: null,
      commission: null,
      result: null,
      realExpenses,
      utility: null,
      pending: true,
    }
  }

  return {
    tripId: trip.id,
    label: tripRouteLabelOf(trip),
    deliveryDate,
    freightValue: profit.freightValue,
    ramplaRent: profit.ramplaRent,
    commission: profit.commission,
    result: profit.result,
    realExpenses,
    utility: profit.result - realExpenses,
    pending: false,
  }
}

/**
 * Sección Utilidad (S13): agrupa todos los montos y gastos de un flete en el mes de su fecha de
 * entrega, sin importar la fecha propia de cada gasto. Los fletes sin fecha de entrega van a
 * `Sin fecha` y los fletes sin valor del flete positivo quedan pendientes; ninguno de los dos
 * participa de los totales del mes. Usa la fórmula S9 y los gastos reales de S8 (cargas de
 * combustible —incluidas las de crédito, únicas que Utilidad suma— + peajes/otros; ignora
 * combustible legado y no resta abonos).
 */
export function utilityReportOf(
  trips: readonly Trip[],
  expenses: readonly Expense[],
  monthKey: string,
): UtilityReport {
  const summary: UtilityMonthSummary = {
    freightTotal: 0,
    ramplaRentTotal: 0,
    commissionTotal: 0,
    realExpensesTotal: 0,
    utilityTotal: 0,
  }
  const monthTrips: UtilityTrip[] = []
  const undatedTrips: UtilityTrip[] = []

  for (const trip of trips) {
    const deliveryDate = normalizeDate(trip.deliveryDate ?? '')
    if (deliveryDate === '') {
      undatedTrips.push(detailOf(trip, expenses))
      continue
    }
    if (deliveryDate.slice(0, 7) !== monthKey) continue

    const detail = detailOf(trip, expenses)
    monthTrips.push(detail)
    if (detail.pending || detail.freightValue === null) continue

    summary.freightTotal += detail.freightValue
    summary.ramplaRentTotal += detail.ramplaRent ?? 0
    summary.commissionTotal += detail.commission ?? 0
    summary.realExpensesTotal += detail.realExpenses
    summary.utilityTotal += detail.utility ?? 0
  }

  return { monthKey, trips: monthTrips, summary, undatedTrips }
}
