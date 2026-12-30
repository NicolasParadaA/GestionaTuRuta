import { useMutation } from '@tanstack/react-query'
import type { TrashedTrip } from '../domain/trip'
import {
  actionErrorOf,
  actionOk,
  logActionFailure,
  type ActionResult,
} from '../../../shared/api/errors'
import { actionMessages, offlineActionErrorOf } from './actionErrors'
import { getDefaultOfflineFletesService } from './offlineService'

/**
 * Trash commands shared by «Mis fletes» and «Papelera». Online with an empty outbox they call
 * the API exactly as before; offline or with pending changes they mutate the local mirror,
 * enqueue FIFO (including permanent purge) and trigger synchronization.
 */
export function useTrashCommands() {
  const service = getDefaultOfflineFletesService()

  const trashMutation = useMutation({
    mutationFn: (tripId: string) => service.trashTrip(tripId),
  })
  const restoreMutation = useMutation({
    mutationFn: ({ trashed }: { tripId: string; trashed: TrashedTrip }) =>
      service.restoreTrip(trashed),
  })
  const permanentDeleteMutation = useMutation({
    mutationFn: (tripId: string) => service.permanentlyDeleteTrip(tripId),
  })

  const trashTrip = async (tripId: string): Promise<ActionResult> => {
    try {
      await trashMutation.mutateAsync(tripId)
      return actionOk()
    } catch (error) {
      logActionFailure('Failed to trash trip in API', error)
      return {
        ok: false,
        error:
          offlineActionErrorOf(error) ?? actionErrorOf(error, actionMessages.deleteTrip),
      }
    }
  }

  const restoreTrip = async (trashed: TrashedTrip): Promise<ActionResult> => {
    try {
      await restoreMutation.mutateAsync({ tripId: trashed.id, trashed })
      return actionOk()
    } catch (error) {
      logActionFailure('Failed to restore trip in API', error)
      return {
        ok: false,
        error:
          offlineActionErrorOf(error) ?? actionErrorOf(error, actionMessages.restoreTrip),
      }
    }
  }

  const permanentlyDeleteTrip = async (tripId: string): Promise<ActionResult> => {
    try {
      await permanentDeleteMutation.mutateAsync(tripId)
      return actionOk()
    } catch (error) {
      logActionFailure('Failed to permanently delete trip in API', error)
      return {
        ok: false,
        error:
          offlineActionErrorOf(error) ??
          actionErrorOf(error, actionMessages.permanentDeleteTrip),
      }
    }
  }

  return { trashTrip, restoreTrip, permanentlyDeleteTrip }
}
