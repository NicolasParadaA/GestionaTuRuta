import { effectiveDateOf, localMonthRangeOf, normalizeDate } from '../../../shared/lib/date'
import type { Advance } from './advance'
import type { Expense } from './expense'
import { expenseEffectiveDateOf } from './expenseOrder'
import { tripDeliveryDateKeyOf } from './movements'
import type { Trip } from './trip'

/**
 * Saldo mensual con arrastre automático (S11).
 *
 * El saldo del mes es el saldo inicial más los abonos del mes menos los gastos reales del mes
 * (cargas de combustible y gastos no combustibles de fletes activos). El saldo inicial del primer
 * mes es `$0`; a partir de ahí arrastra el sobrante o déficit de todos los movimientos con fecha
 * anteriores al comienzo del rango. Los movimientos sin fecha (`Sin fecha`) quedan fuera de todos
 * los totales y nunca se reparten en un mes.
 */
export type MonthlyBalance = {
  /** Arrastre de todos los movimientos con fecha anteriores al comienzo del rango. */
  openingBalance: number
  /** Abonos con fecha efectiva dentro del rango. */
  advances: number
  /** Gastos reales (cargas de combustible y gastos no combustibles) dentro del rango. */
  expenses: number
  /** Saldo inicial + abonos − gastos. */
  closingBalance: number
}

/** Rótulos visibles aprobados para el saldo mensual y su detalle. */
export const monthlyBalanceLabels = {
  title: 'Saldo del mes',
  opening: 'Saldo inicial',
  advances: 'Abonos',
  expenses: 'Gastos',
  closing: 'Saldo final',
  carryoverNote:
    'El saldo inicial arrastra automáticamente el sobrante o déficit de los meses anteriores.',
  undatedNote: 'Los movimientos sin fecha quedan fuera del saldo.',
} as const

/** Fecha efectiva de un abono: la propia normalizada o, si falta, la fecha de entrega del flete. */
export const advanceEffectiveDateOf = (advance: Advance, trip: Trip): string =>
  effectiveDateOf(advance.date, normalizeDate(trip.deliveryDate ?? ''))

type BalanceMovement = {
  kind: 'advance' | 'expense'
  /** Fecha efectiva `YYYY-MM-DD`, o `''` cuando el movimiento queda en `Sin fecha`. */
  date: string
  amount: number
}

/**
 * Movimientos fechados que participan del saldo: abonos de los fletes activos y gastos reales de
 * esos mismos fletes. Ignora gastos legados de categoría `fuel` (la carga ya los representa),
 * gastos sin flete activo o generales, y fletes en papelera (que no llegan en `trips`).
 */
function balanceMovementsOf(
  trips: readonly Trip[],
  expenses: readonly Expense[],
): BalanceMovement[] {
  const movements: BalanceMovement[] = []

  for (const trip of trips) {
    const deliveryDate = tripDeliveryDateKeyOf(trip)

    for (const load of trip.fuelLoads) {
      movements.push({
        kind: 'expense',
        date: deliveryDate,
        amount: load.amount ?? 0,
      })
    }

    for (const advance of trip.advances) {
      movements.push({
        kind: 'advance',
        date: advanceEffectiveDateOf(advance, trip),
        amount: advance.amount ?? 0,
      })
    }
  }

  const activeTripIds = new Set(trips.map((trip) => trip.id))
  for (const expense of expenses) {
    if (expense.category !== 'toll' && expense.category !== 'other') continue
    const tripId: string | null = expense.tripId
    if (tripId === null || !activeTripIds.has(tripId)) continue

    movements.push({
      kind: 'expense',
      date: expenseEffectiveDateOf(expense, trips),
      amount: expense.amount ?? 0,
    })
  }

  return movements
}

const isInRange = (date: string, from: string, to: string): boolean => {
  if (date === '') return false
  if (from !== '' && date < from) return false
  if (to !== '' && date > to) return false
  return true
}

/**
 * Saldo de un rango de fechas inclusivo: el saldo inicial arrastra todos los movimientos con
 * fecha anteriores a `from`; los abonos y gastos se suman solo si su fecha cae dentro del rango
 * (bordes incluidos) y los movimientos sin fecha quedan fuera. Sin `from` no hay arrastre previo;
 * sin `to` el rango sigue abierto hacia adelante.
 */
export function monthlyBalanceInRangeOf(
  trips: readonly Trip[],
  expenses: readonly Expense[],
  from: string,
  to: string,
): MonthlyBalance {
  const fromKey = normalizeDate(from)
  const toKey = normalizeDate(to)

  let openingBalance = 0
  let advances = 0
  let totalExpenses = 0

  for (const movement of balanceMovementsOf(trips, expenses)) {
    if (movement.date === '') continue

    const signedAmount = movement.kind === 'advance' ? movement.amount : -movement.amount
    if (fromKey !== '' && movement.date < fromKey) {
      openingBalance += signedAmount
      continue
    }
    if (!isInRange(movement.date, fromKey, toKey)) continue

    if (movement.kind === 'advance') advances += movement.amount
    else totalExpenses += movement.amount
  }

  return {
    openingBalance,
    advances,
    expenses: totalExpenses,
    closingBalance: openingBalance + advances - totalExpenses,
  }
}

/** Saldo del mes calendario local de `referenceDate` (hoy por defecto), con su arrastre. */
export function monthlyBalanceOf(
  trips: readonly Trip[],
  expenses: readonly Expense[],
  referenceDate: Date = new Date(),
): MonthlyBalance {
  const { from, to } = localMonthRangeOf(referenceDate)
  return monthlyBalanceInRangeOf(trips, expenses, from, to)
}
