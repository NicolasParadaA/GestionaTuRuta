import { localMonthRangeOf, normalizeDate } from '../../../shared/lib/date'
import { isContentfulAdvance } from './advance'
import {
  fuelPaymentMethodLabels,
  isCreditFuelPaymentMethod,
  missingFuelPaymentMethodLabel,
} from './fuelLoad'
import {
  advanceEffectiveDateOf,
  type MonthlySummary,
} from './monthlySummary'
import {
  movementCategoryLabelOf,
  movementsOf,
  type Movement,
} from './movements'
import type { Expense } from './expense'
import type { Trip } from './trip'

/**
 * Método de pago elegido en el filtro de «Mis gastos»: todos, Efectivo o las cargas sin método.
 * Shell y Copec con crédito no se ofrecen porque esas cargas viven solo en Créditos y Utilidad.
 */
export type ExpenseMethodFilter = 'all' | 'cash' | 'missing'

/** Opciones del selector de método en el orden aprobado. */
export const expenseMethodFilters: readonly ExpenseMethodFilter[] = [
  'all',
  'cash',
  'missing',
]

/** Etiquetas exactas del selector de método de pago. */
export const expenseMethodFilterLabels: Record<ExpenseMethodFilter, string> = {
  all: 'Todos los métodos',
  cash: fuelPaymentMethodLabels.cash,
  missing: missingFuelPaymentMethodLabel,
}

/**
 * Filtros combinables de «Mis gastos» (S10): rango de fechas inclusivo, búsqueda por categoría y
 * método de pago. El rango vacío en ambos extremos significa «sin límite de fechas»; un extremo
 * vacío deja ese lado abierto.
 */
export type ExpenseFilters = {
  /** Primer día incluido en `YYYY-MM-DD`, o `''` sin límite inferior. */
  dateFrom: string
  /** Último día incluido en `YYYY-MM-DD`, o `''` sin límite superior. */
  dateTo: string
  /** Texto a buscar en la categoría visible del movimiento y la descripción de «Otros». */
  query: string
  method: ExpenseMethodFilter
}

/**
 * Filtros con los que abre «Mis gastos» (S10): el mes calendario local actual, sin texto y con
 * todos los métodos. El mismo valor es el que restablece «Limpiar filtros», así la pantalla y sus
 * totales arrancan en el mes actual y nunca mezclan un resumen mensual con una lista histórica.
 */
export function defaultExpenseFilters(referenceDate: Date = new Date()): ExpenseFilters {
  const { from, to } = localMonthRangeOf(referenceDate)
  return { dateFrom: from, dateTo: to, query: '', method: 'all' }
}

/** Si los filtros son exactamente el valor por defecto del mes de `referenceDate`. */
export function isDefaultExpenseFilters(
  filters: ExpenseFilters,
  referenceDate: Date = new Date(),
): boolean {
  const defaults = defaultExpenseFilters(referenceDate)
  return (
    normalizeDate(filters.dateFrom) === defaults.dateFrom &&
    normalizeDate(filters.dateTo) === defaults.dateTo &&
    filters.query.trim() === '' &&
    filters.method === 'all'
  )
}

/** Texto comparable: minúsculas y sin tildes, para buscar «colacion» y encontrar «Colación». */
const searchTextOf = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()

/** Si una fecha `YYYY-MM-DD` cae dentro del rango inclusivo; sin extremos no restringe fechas. */
export function isDateInExpenseRange(date: string, from: string, to: string): boolean {
  const fromKey = normalizeDate(from)
  const toKey = normalizeDate(to)
  if (fromKey === '' && toKey === '') return true
  if (date === '') return false
  if (fromKey !== '' && date < fromKey) return false
  if (toKey !== '' && date > toKey) return false
  return true
}

/** Si un movimiento cumple a la vez todos los filtros activos. */
export function matchesExpenseFilters(movement: Movement, filters: ExpenseFilters): boolean {
  // Las cargas de crédito nunca aparecen en «Mis gastos», aunque la lista recibida las traiga.
  if (movement.kind === 'fuel' && isCreditFuelPaymentMethod(movement.paymentMethod)) return false

  if (!isDateInExpenseRange(movement.date, filters.dateFrom, filters.dateTo)) return false

  if (filters.method !== 'all') {
    if (movement.kind !== 'fuel') return false
    if (filters.method === 'missing') {
      if (movement.paymentMethod !== null) return false
    } else if (movement.paymentMethod !== filters.method) {
      return false
    }
  }

  const query = searchTextOf(filters.query.trim())
  if (query === '') return true
  const haystack = searchTextOf(
    `${movementCategoryLabelOf(movement.category)} ${movement.title}`,
  )
  return haystack.includes(query)
}

/** Filtra la lista unificada por los filtros combinables; devuelve una lista nueva. */
export function filterMovementsWithFilters(
  movements: readonly Movement[],
  filters: ExpenseFilters,
): Movement[] {
  return movements.filter((movement) => matchesExpenseFilters(movement, filters))
}

/**
 * Totales de la lista filtrada: gasto total, monto de combustible, monto de gastos por categoría y
 * litros crudos de cargas. Los montos y litros nulos suman cero; los litros no se redondean acá.
 */
function movementTotalsOf(movements: readonly Movement[]): Pick<
  MonthlySummary,
  'totalSpent' | 'fuelAmount' | 'tollAndOtherAmount' | 'fuelLiters'
> {
  let totalSpent = 0
  let fuelAmount = 0
  let tollAndOtherAmount = 0
  let fuelLiters = 0

  for (const movement of movements) {
    const amount = movement.amount ?? 0
    totalSpent += amount
    if (movement.kind === 'fuel') {
      fuelAmount += amount
      fuelLiters += movement.liters ?? 0
    } else {
      tollAndOtherAmount += amount
    }
  }

  return { totalSpent, fuelAmount, tollAndOtherAmount, fuelLiters }
}

/**
 * Resumen de «Mis gastos» para los filtros activos: totales de la lista filtrada, litros crudos de
 * las cargas que pasan los filtros y abonos cuya fecha efectiva cae en el rango de fechas.
 *
 * Las cargas de crédito quedan fuera por construcción de `movementsOf`. Con los filtros por
 * defecto (mes calendario actual) coincide con el resumen mensual de Inicio. Los filtros de texto
 * y método solo recortan movimientos; los abonos no tienen método ni categoría de gasto, así que
 * se recortan solo por el rango de fechas.
 */
export function expenseSummaryOf(
  trips: readonly Trip[],
  expenses: readonly Expense[],
  filters: ExpenseFilters,
): MonthlySummary {
  const visible = filterMovementsWithFilters(movementsOf(trips, expenses), filters)
  const totals = movementTotalsOf(visible)

  let advancesReceived = 0
  for (const trip of trips) {
    for (const advance of trip.advances) {
      if (!isContentfulAdvance(advance)) continue
      const date = normalizeDate(advanceEffectiveDateOf(advance, trip))
      if (!isDateInExpenseRange(date, filters.dateFrom, filters.dateTo)) continue
      advancesReceived += advance.amount ?? 0
    }
  }

  return { ...totals, advancesReceived }
}
