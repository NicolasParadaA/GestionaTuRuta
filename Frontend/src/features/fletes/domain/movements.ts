import { normalizeDate } from '../../../shared/lib/date'
import {
  isContentfulExpense,
  isExpenseCategory,
  otherExpenseDescriptionOf,
  type Expense,
  type ExpenseCategory,
  type ExpenseCategoryValue,
} from './expense'
import { expenseCategoryLabels } from './expenseCategories'
import { expenseEffectiveDateOf } from './expenseOrder'
import { isContentfulFuelLoad, isCreditFuelLoad, type FuelPaymentMethod } from './fuelLoad'
import type { Trip } from './trip'

/** El título exacto de una carga de combustible en «Movimientos registrados». */
export const fuelMovementTitle = 'Diésel'

/** La categoría visible de cada movimiento: las cargas son «Combustible»; los gastos su categoría. */
export const movementCategoryLabels: Record<'fuel' | ExpenseCategory, string> = {
  fuel: 'Combustible',
  ...expenseCategoryLabels,
}

/** Etiqueta visible de la categoría de un movimiento legado o vigente; tolera null. */
export function movementCategoryLabelOf(
  category: ExpenseCategoryValue | null | undefined,
): string {
  if (category === 'fuel') return movementCategoryLabels.fuel
  if (category === null || category === undefined) return 'Gasto'
  return movementCategoryLabels[category]
}

/** Una carga de combustible vista como movimiento de la lista unificada. */
export type FuelMovement = {
  /** Identidad única dentro de la lista, con prefijo para no chocar con un gasto. */
  id: string
  kind: 'fuel'
  category: 'fuel'
  title: string
  /** Fecha de entrega local del flete, normalizada a `YYYY-MM-DD`, o `''` si falta. */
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
  /**
   * La etiqueta visible: la categoría del gasto o, para «Otros», su descripción (o «Sin
   * descripción» en históricos vacíos).
   */
  title: string
  /** Fecha efectiva normalizada a `YYYY-MM-DD` (la propia o la entrega del flete), o `''`. */
  date: string
  /** `origen → destino` de su flete; `''` si el flete no tiene ruta. */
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

/** «origen → destino» con el mismo criterio que la tarjeta del flete: sin flecha si falta un extremo. */
const routeTextOf = (trip: Trip | undefined): string => {
  if (trip === undefined) return ''
  if (trip.origin !== '' && trip.destination !== '') return `${trip.origin} → ${trip.destination}`
  if (trip.origin !== '') return trip.origin
  return trip.destination
}

/** La fecha de entrega local del flete, normalizada, o `''` cuando aún no la tiene. */
export const tripDeliveryDateKeyOf = (trip: Trip): string => normalizeDate(trip.deliveryDate ?? '')

/**
 * Lista unificada «Movimientos registrados»: cargas de combustible y gastos de los fletes activos.
 *
 * Excluye por completo las cargas de crédito (Shell/Copec), que se administran en la pantalla
 * Créditos y solo suman en Utilidad (S6/S11). Las cargas y los gastos sin fecha propia usan la
 * fecha de entrega del flete (S10); los gastos con fecha propia usan la suya. Los gastos
 * generales, huérfanos o de fletes fuera de la lista activa (por ejemplo, en papelera) no se
 * muestran: solo se listan gastos propios de fletes activos.
 *
 * Para «Otros» el título es su descripción (o «Sin descripción» si el histórico está vacío), así
 * la lista lo muestra y la búsqueda puede encontrarlo. El resto de categorías usa su etiqueta.
 *
 * Orden: fecha de más reciente a más antigua; los movimientos sin fecha van al final. Los empates
 * mantienen el orden de origen —primero las cargas en el orden de sus fletes y luego los gastos en
 * el de su lista—, así el orden es estable. Los importes y litros quedan sin formatear para que la
 * UI use `formatMoney`/`formatDecimal`.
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
    const date = tripDeliveryDateKeyOf(trip)
    const route = routeTextOf(trip)

    for (const load of trip.fuelLoads) {
      if (!isContentfulFuelLoad(load) || isCreditFuelLoad(load)) continue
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
    if (!isContentfulExpense(expense)) continue
    const category = expense.category
    if (!isExpenseCategory(category)) continue
    const trip = trips.find((candidate) => candidate.id === expense.tripId)
    if (trip === undefined) continue

    add({
      id: `expense:${expense.id}`,
      kind: 'expense',
      category,
      title:
        category === 'other'
          ? otherExpenseDescriptionOf(expense)
          : movementCategoryLabels[category],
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
