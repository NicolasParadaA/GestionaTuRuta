import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { Expense } from '../domain/expense'
import { isExpenseLockedByFinishedTrip } from '../domain/finishedLock'
import type { Trip } from '../domain/trip'
import {
  actionOk,
  logActionFailure,
  type ActionResult,
} from '../../../shared/api/errors'
import {
  actionMessages,
  expenseActionErrorOf,
  lockedActionError,
} from './actionErrors'
import { queryKeys } from './cache'
import { getDefaultOfflineFletesService } from './offlineService'

/**
 * Comandos de guardado y eliminación de un gasto en «Mis gastos».
 *
 * Sin cola pendiente llaman a la API como antes (conservando errores 409 y validaciones); offline
 * o con cola aplican el merge local sobre el snapshot, encolan `expense.replaceAll` y devuelven
 * la forma `ActionResult` que espera la pantalla. El bloqueo de flete terminado se valida tanto
 * en la pantalla como en el servicio local.
 */
export function useExpenseCommands(trips: readonly Trip[]) {
  const service = getDefaultOfflineFletesService()
  const queryClient = useQueryClient()

  const currentExpenses = async (): Promise<Expense[]> => {
    const cached = queryClient.getQueryData<Expense[]>(queryKeys.expenses)
    if (cached !== undefined) return cached
    return await service.loadExpenses()
  }

  const replaceExpenses = useMutation({
    mutationFn: ({ changed, removed }: { changed: Expense[]; removed: string[] }) =>
      service.replaceAllExpenses(changed, removed),
  })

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

  const deleteExpense = async (
    deletingId: string,
    deletingExpense: Expense | undefined,
  ): Promise<ActionResult> => {
    if (
      deletingExpense !== undefined &&
      isExpenseLockedByFinishedTrip(deletingExpense, trips)
    ) {
      return { ok: false, error: lockedActionError() }
    }

    try {
      await currentExpenses()
    } catch (error) {
      logActionFailure('Failed to load expenses before deleting in API', error)
      return {
        ok: false,
        error: expenseActionErrorOf(error, actionMessages.deleteExpense),
      }
    }

    try {
      await replaceExpenses.mutateAsync({ changed: [], removed: [deletingId] })
    } catch (error) {
      logActionFailure('Failed to delete expense in API', error)
      return {
        ok: false,
        error: expenseActionErrorOf(error, actionMessages.deleteExpense),
      }
    }
    return actionOk()
  }

  return { saveExpense, deleteExpense }
}
