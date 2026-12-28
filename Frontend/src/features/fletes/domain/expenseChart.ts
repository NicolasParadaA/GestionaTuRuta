import { isInMonth } from '../../../shared/lib/date'
import type { Expense } from './expense'
import { expenseCategoryLabels } from './expenseCategories'
import {
  fuelPaymentMethodLabels,
  missingFuelPaymentMethodLabel,
  normalizeFuelPaymentMethod,
  type FuelPaymentMethod,
} from './fuelLoad'
import { monthlyExpenseMovementsOf } from './monthlyBalance'
import type { Trip } from './trip'

/** Textos visibles aprobados de la gráfica de gastos del mes en Inicio (S12). */
export const expenseChartLabels = {
  title: 'Gastos del mes',
  total: 'Total del mes',
  empty: 'No hay gastos registrados este mes',
} as const

/** Identidad estable de cada barra de la gráfica de gastos. */
export type ExpenseChartBucketId =
  | 'fuel:cash'
  | 'fuel:shell'
  | 'fuel:copec'
  | 'fuel:missing'
  | 'toll'
  | 'other'

type BucketDefinition = {
  id: ExpenseChartBucketId
  label: string
}

const bucketDefinitions: readonly BucketDefinition[] = [
  { id: 'fuel:cash', label: fuelPaymentMethodLabels.cash },
  { id: 'fuel:shell', label: fuelPaymentMethodLabels.shell },
  { id: 'fuel:copec', label: fuelPaymentMethodLabels.copec },
  { id: 'fuel:missing', label: missingFuelPaymentMethodLabel },
  { id: 'toll', label: expenseCategoryLabels.toll },
  { id: 'other', label: expenseCategoryLabels.other },
]

const fuelBucketIds: Record<FuelPaymentMethod, ExpenseChartBucketId> = {
  cash: 'fuel:cash',
  shell: 'fuel:shell',
  copec: 'fuel:copec',
}

const fuelBucketIdOf = (paymentMethod: unknown): ExpenseChartBucketId => {
  const method = normalizeFuelPaymentMethod(paymentMethod)
  return method === null ? 'fuel:missing' : fuelBucketIds[method]
}

export type ExpenseChartBucket = {
  id: ExpenseChartBucketId
  label: string
  amount: number
}

export type MonthlyExpenseChart = {
  /** Barras con monto distinto de cero, en el orden aprobado: métodos, Falta especificar, Peajes y Otros. */
  buckets: ExpenseChartBucket[]
  /** Todas las cargas de combustible y gastos `toll`/`other` del mes, incluidas las cargas sin método. */
  total: number
}

/**
 * Gráfica de gastos del mes calendario local de `referenceDate` (hoy por defecto) para Inicio
 * (S12). Usa las mismas reglas de fecha y elegibilidad que el saldo mensual (S11): cargas de
 * combustible de fletes activos atribuidas a la fecha de entrega de su flete, agrupadas por
 * método de pago (`Efectivo`, `Shell`, `Copec` o `Falta especificar` cuando una carga no lo
 * tiene) y gastos no combustibles `toll`/`other` con su fecha efectiva. Ignora gastos legados
 * `fuel`, gastos generales o huérfanos y movimientos sin fecha o con entrega faltante. El total
 * reconcilia con los gastos reales del mes.
 */
export function monthlyExpenseChartOf(
  trips: readonly Trip[],
  expenses: readonly Expense[],
  referenceDate: Date = new Date(),
): MonthlyExpenseChart {
  const amounts: Record<ExpenseChartBucketId, number> = {
    'fuel:cash': 0,
    'fuel:shell': 0,
    'fuel:copec': 0,
    'fuel:missing': 0,
    toll: 0,
    other: 0,
  }

  let total = 0
  for (const movement of monthlyExpenseMovementsOf(trips, expenses)) {
    if (movement.date === '' || !isInMonth(movement.date, referenceDate)) continue

    const bucketId: ExpenseChartBucketId =
      movement.kind === 'fuel'
        ? fuelBucketIdOf(movement.paymentMethod)
        : movement.category === 'toll'
          ? 'toll'
          : 'other'
    amounts[bucketId] += movement.amount
    total += movement.amount
  }

  const buckets = bucketDefinitions
    .map((definition) => ({
      id: definition.id,
      label: definition.label,
      amount: amounts[definition.id],
    }))
    .filter((bucket) => bucket.amount !== 0)

  return { buckets, total }
}
