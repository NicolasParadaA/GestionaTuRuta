import { isInMonth } from '../../../shared/lib/date'
import { expenseCategories, type Expense, type ExpenseCategory } from './expense'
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
  | ExpenseCategory

type BucketDefinition = {
  id: ExpenseChartBucketId
  label: string
}

const bucketDefinitions: readonly BucketDefinition[] = [
  { id: 'fuel:cash', label: fuelPaymentMethodLabels.cash },
  { id: 'fuel:shell', label: fuelPaymentMethodLabels.shell },
  { id: 'fuel:copec', label: fuelPaymentMethodLabels.copec },
  { id: 'fuel:missing', label: missingFuelPaymentMethodLabel },
  ...expenseCategories.map((category) => ({
    id: category,
    label: expenseCategoryLabels[category],
  })),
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
  /** Barras con monto distinto de cero, en el orden del catálogo: métodos, Falta especificar y categorías. */
  buckets: ExpenseChartBucket[]
  /** Todas las cargas de combustible y gastos del catálogo vigente del mes, incluidas las cargas sin método. */
  total: number
}

/**
 * Gráfica de gastos del mes calendario local de `referenceDate` (hoy por defecto) para Inicio
 * (S12). Usa las mismas reglas de fecha y elegibilidad que el saldo mensual (S11): cargas de
 * combustible de fletes activos atribuidas a la fecha de entrega de su flete, agrupadas por
 * método de pago (`Efectivo`, `Shell (crédito)`, `Copec (crédito)` o `Falta especificar` cuando
 * una carga no lo tiene) y gastos por categoría (`Peajes`, `Repuestos`, `Alimentación`, `Pasajes`,
 * `Otros`) con su fecha efectiva. Las cargas de crédito quedan excluidas por
 * `monthlyExpenseMovementsOf` (S6). Ignora gastos legados `fuel`, gastos generales o huérfanos y
 * movimientos sin fecha o con entrega faltante. El total reconcilia con los gastos reales del mes.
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
    parts: 0,
    food: 0,
    fares: 0,
    other: 0,
  }

  let total = 0
  for (const movement of monthlyExpenseMovementsOf(trips, expenses)) {
    if (movement.date === '' || !isInMonth(movement.date, referenceDate)) continue

    const bucketId: ExpenseChartBucketId =
      movement.kind === 'fuel'
        ? fuelBucketIdOf(movement.paymentMethod)
        : movement.category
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
