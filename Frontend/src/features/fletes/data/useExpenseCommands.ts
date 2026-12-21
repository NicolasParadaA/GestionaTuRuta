import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { Expense } from '../domain/expense'
import { isExpenseLockedByFinishedTrip } from '../domain/finishedLock'
import type { Trip } from '../domain/trip'
import { listExpensesFromApi, replaceAllExpensesInApi } from './apiExpenseRepository'
import { queryKeys, storeAllExpensesInCache } from './queries'

/**
 * Comandos de guardado y eliminación de un gasto en «Mis gastos».
 *
 * Espera la lista vigente antes de editar (de la caché o de la API si la carga inicial sigue
 * pendiente), aplica solo el gasto tocado o eliminado con `PUT /expenses` —merge por id que nunca
 * envía gastos protegidos de otros fletes— y refleja la lista completa que devuelve la API.
 * Ambos comandos devuelven si la API confirmó el cambio para que la pantalla recién entonces
 * cierre su diálogo.
 */
export function useExpenseCommands(trips: readonly Trip[]) {
  const queryClient = useQueryClient()

  /** Lista vigente de gastos; si la carga inicial sigue pendiente, la espera antes de editar. */
  const currentExpenses = async (): Promise<Expense[] | null> => {
    const cached = queryClient.getQueryData<Expense[]>(queryKeys.expenses)
    if (cached !== undefined) return cached
    try {
      return await queryClient.query({
        queryKey: queryKeys.expenses,
        queryFn: listExpensesFromApi,
      })
    } catch {
      return null
    }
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
  const saveExpense = async (saved: Expense): Promise<boolean> => {
    if (isExpenseLockedByFinishedTrip(saved, trips)) return false
    const current = await currentExpenses()
    if (current === null) return false
    const existing = current.find((expense) => expense.id === saved.id)
    if (existing !== undefined && isExpenseLockedByFinishedTrip(existing, trips)) return false

    try {
      await replaceExpenses.mutateAsync({ changed: [saved], removed: [] })
    } catch (error) {
      console.error('Failed to save expenses in API', error)
      return false
    }
    return true
  }

  /** Confirmación aceptada: borra ese gasto de la API y refleja la lista que devuelve. */
  const deleteExpense = async (
    deletingId: string,
    deletingExpense: Expense | undefined,
  ): Promise<boolean> => {
    if (deletingExpense !== undefined && isExpenseLockedByFinishedTrip(deletingExpense, trips)) {
      return false
    }
    const current = await currentExpenses()
    if (current === null) return false

    try {
      await replaceExpenses.mutateAsync({ changed: [], removed: [deletingId] })
    } catch (error) {
      console.error('Failed to delete expense in API', error)
      return false
    }
    return true
  }

  return { saveExpense, deleteExpense }
}
