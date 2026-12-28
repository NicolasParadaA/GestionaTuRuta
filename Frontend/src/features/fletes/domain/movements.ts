import { normalizeDate } from '../../../shared/lib/date'
import type { Expense, ExpenseCategory } from './expense'
import {
  matchesExpenseCategoryFilter,
  type ExpenseCategoryFilter,
} from './expenseCategories'
import { expenseEffectiveDateOf } from './expenseOrder'
import {
  fuelPaymentMethodLabels,
  isContentfulFuelLoad,
  missingFuelPaymentMethodLabel,
  type FuelPaymentMethod,
} from './fuelLoad'
import type { Trip } from './trip'

/** El título exacto de una carga de combustible en «Movimientos registrados». */
export const fuelMovementTitle = 'Diésel'

/** Una carga de combustible vista como movimiento de la lista unificada. */
export type FuelMovement = {
  /** Identidad única dentro de la lista, con prefijo para no chocar con un gasto. */
  id: string
  kind: 'fuel'
  category: 'fuel'
  title: string
  /** Fecha local del flete, normalizada a `YYYY-MM-DD`, o `''` si el flete no tiene fecha. */
  date: string
  /** `origen → destino` del flete, o la parte que exista; `''` si no hay ruta. */
  route: string
  amount: number | null
  liters: number | null
  paymentMethod: FuelPaymentMethod | null
  needsReview: false
  tripId: string
  loadId: string
  expenseId: null
}

/** Un gasto guardado de un flete visto como movimiento de la lista unificada. */
export type ExpenseMovement = {
  /** Identidad única dentro de la lista, con prefijo para no chocar con una carga. */
  id: string
  kind: 'expense'
  category: ExpenseCategory
  /** El concepto del gasto, tal como lo escribió el chofer. */
  title: string
  /** Fecha efectiva normalizada a `YYYY-MM-DD` (la propia o la de su flete), o `''`. */
  date: string
  /** `origen → destino` de su flete; `''` si no tiene flete o el flete no tiene ruta. */
  route: string
  amount: number | null
  liters: null
  paymentMethod: null
  needsReview: boolean
  tripId: string
  loadId: null
  expenseId: string
}

export type Movement = FuelMovement | ExpenseMovement

/** Filtros de la lista unificada: todos, categoría de gasto o método de combustible. */
export type MovementFilter = 'all' | ExpenseCategory | FuelPaymentMethod | 'missing'

export const movementFilters: readonly MovementFilter[] = [
  'all',
  'toll',
  'other',
  'cash',
  'shell',
  'copec',
  'missing',
]

export const movementFilterLabels: Record<MovementFilter, string> = {
  all: 'Todos',
  toll: 'Peajes',
  other: 'Otros',
  cash: fuelPaymentMethodLabels.cash,
  shell: fuelPaymentMethodLabels.shell,
  copec: fuelPaymentMethodLabels.copec,
  missing: missingFuelPaymentMethodLabel,
}

/** «origen → destino» con el mismo criterio que la tarjeta del flete: sin flecha si falta un extremo. */
const routeTextOf = (trip: Trip | undefined): string => {
  if (trip === undefined) return ''
  if (trip.origin !== '' && trip.destination !== '') return `${trip.origin} → ${trip.destination}`
  if (trip.origin !== '') return trip.origin
  return trip.destination
}

/**
 * Lista unificada «Movimientos registrados»: cargas de combustible y gastos de todos los fletes.
 *
 * Orden: fecha (efectiva para gastos, la del flete para cargas) de más reciente a más antigua;
 * los movimientos sin fecha van al final. Los empates mantienen el orden de origen —primero las
 * cargas en el orden de sus fletes y luego los gastos en el de su lista—, así el orden es estable.
 * Los importes y litros quedan sin formatear para que la UI use `formatMoney`/`formatDecimal`.
 */
export function movementsOf(
  trips: readonly Trip[],
  expenses: readonly Expense[],
): Movement[] {
  const dated: Movement[] = []
  const undated: Movement[] = []

  const add = (movement: Movement): void => {
    if (movement.date === '') undated.push(movement)
    else dated.push(movement)
  }

  for (const trip of trips) {
    const date = normalizeDate(trip.date)
    const route = routeTextOf(trip)

    for (const load of trip.fuelLoads) {
      if (!isContentfulFuelLoad(load)) continue
      add({
        id: `fuel:${trip.id}:${load.id}`,
        kind: 'fuel',
        category: 'fuel',
        title: fuelMovementTitle,
        date,
        route,
        amount: load.amount,
        liters: load.liters,
        paymentMethod: load.paymentMethod,
        needsReview: false,
        tripId: trip.id,
        loadId: load.id,
        expenseId: null,
      })
    }
  }

  for (const expense of expenses) {
    if (expense.category === 'fuel') continue
    const trip =
      expense.tripId === null
        ? undefined
        : trips.find((candidate) => candidate.id === expense.tripId)

    add({
      id: `expense:${expense.id}`,
      kind: 'expense',
      category: expense.category,
      title: expense.concept,
      date: expenseEffectiveDateOf(expense, trips),
      route: routeTextOf(trip),
      amount: expense.amount,
      liters: null,
      paymentMethod: null,
      needsReview: expense.needsReview,
      tripId: expense.tripId,
      loadId: null,
      expenseId: expense.id,
    })
  }

  dated.sort((left, right) => {
    if (left.date === right.date) return 0
    return left.date < right.date ? 1 : -1
  })

  return [...dated, ...undated]
}

/** Si un movimiento pasa el filtro de categoría o método elegido. */
export function matchesMovementFilter(movement: Movement, filter: MovementFilter): boolean {
  if (filter === 'all') return true
  if (filter === 'toll' || filter === 'other') {
    return movement.kind === 'expense' && movement.category === filter
  }
  if (movement.kind !== 'fuel') return false
  if (filter === 'missing') return movement.paymentMethod === null
  return movement.paymentMethod === filter
}

/** Filtra los movimientos por el filtro elegido (`all` devuelve una copia). */
export function filterMovements(
  movements: readonly Movement[],
  filter: MovementFilter,
): Movement[] {
  if (filter === 'all') return [...movements]
  return movements.filter((movement) => matchesMovementFilter(movement, filter))
}

/** Filtra los movimientos por el chip de categoría elegido (`all` devuelve una copia). */
export function filterMovementsByCategory(
  movements: readonly Movement[],
  filter: ExpenseCategoryFilter,
): Movement[] {
  if (filter === 'all') return [...movements]
  return movements.filter(
    (movement) =>
      movement.kind === 'expense' &&
      matchesExpenseCategoryFilter(movement.category, filter),
  )
}
