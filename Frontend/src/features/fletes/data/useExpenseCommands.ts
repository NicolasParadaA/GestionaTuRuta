import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { Expense } from '../domain/expense'
import { isExpenseLockedByFinishedTrip } from '../domain/finishedLock'
import type { Trip } from '../domain/trip'
import { listExpensesFromApi, replaceAllExpensesInApi } from './apiExpenseRepository'
import { actionOk, logActionFailure, type ActionResult } from '../../../shared/api/errors'
import { actionMessages, expenseActionErrorOf, lockedActionError } from './actionErrors'
import { queryKeys, storeAllExpensesInCache } from './queries'

/**
 * Comandos de guardado y eliminación de un gasto en «Mis gastos».
 *
 * Espera la lista vigente antes de editar (de la caché o de la API si la carga inicial sigue
 * pendiente), aplica solo el gasto tocado o eliminado con `PUT /expenses` —merge por id que nunca
 * envía gastos protegidos de otros fletes— y refleja la lista completa que devuelve la API.
 * Ambos comandos devuelven un `ActionResult` con el mensaje es-CL del fallo para que la pantalla
 * mantenga el diálogo abierto y muestre el aviso, y solo cierran cuando la API confirma.
 */
export function useExpenseCommands(trips: readonly Trip[]) {
  const queryClient = useQueryClient()

  /** Lista vigente de gastos; si la carga inicial sigue pendiente, la espera antes de editar. */
  const currentExpenses = async (): Promise<Expense[]> => {
    const cached = queryClient.getQueryData<Expense[]>(queryKeys.expenses)
    if (cached !== undefined) return cached
    return await queryClient.query({
      queryKey: queryKeys.expenses,
      queryFn: listExpensesFromApi,
    })
  }

  /**
   * Aplica en la API solo los gastos tocados y los eliminados: `PUT /expenses` hace merge por id
   * sobre lo guardado, así un gasto protegido de un flete terminado nunca viaja en el payload de
   * otra edición.
   */
  const replaceExpenses = useMutation({
    mutationFn: ({ changed, removed }: { changed: Expense[]; removed: string[] }) =>
      replaceAllExpensesInApi(changed, removed),
    onSuccess: (applied) => storeAllExpensesInCache(queryClient, applied),
  })

  /** Guarda un alta o edición del modal en la API y refleja la lista completa que devuelve. */
  const saveExpense = async (saved: Expense): Promise<ActionResult> => {
    if (isExpenseLockedByFinishedTrip(saved, trips)) {
      return { ok: false, error: lockedActionError() }
    }

    let current: Expense[]
    try {
      current = await currentExpenses()
    } catch (error) {
      logActionFailure('Failed to load expenses before saving in API', error)
      return { ok: false, error: expenseActionErrorOf(error, actionMessages.saveExpense) }
    }
    const existing = current.find((expense) => expense.id === saved.id)
    if (existing !== undefined && isExpenseLockedByFinishedTrip(existing, trips)) {
      return { ok: false, error: lockedActionError() }
    }

    try {
      await replaceExpenses.mutateAsync({ changed: [saved], removed: [] })
    } catch (error) {
      logActionFailure('Failed to save expenses in API', error)
      return { ok: false, error: expenseActionErrorOf(error, actionMessages.saveExpense) }
    }
    return actionOk()
  }

  /** Confirmación aceptada: borra ese gasto de la API y refleja la lista que devuelve. */
  const deleteExpense = async (
    deletingId: string,
    deletingExpense: Expense | undefined,
  ): Promise<ActionResult> => {
    if (deletingExpense !== undefined && isExpenseLockedByFinishedTrip(deletingExpense, trips)) {
      return { ok: false, error: lockedActionError() }
    }

    try {
      await currentExpenses()
    } catch (error) {
      logActionFailure('Failed to load expenses before deleting in API', error)
      return { ok: false, error: expenseActionErrorOf(error, actionMessages.deleteExpense) }
    }

    try {
      await replaceExpenses.mutateAsync({ changed: [], removed: [deletingId] })
    } catch (error) {
      logActionFailure('Failed to delete expense in API', error)
      return { ok: false, error: expenseActionErrorOf(error, actionMessages.deleteExpense) }
    }
    return actionOk()
  }

  return { saveExpense, deleteExpense }
}
