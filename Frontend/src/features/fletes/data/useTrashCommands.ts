import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { TrashedTrip } from '../domain/trip'
import {
  permanentlyDeleteTripInApi,
  restoreTripInApi,
  trashTripInApi,
} from './apiTripRepository'
import {
  actionErrorOf,
  actionOk,
  logActionFailure,
  type ActionResult,
} from '../../../shared/api/errors'
import { actionMessages } from './actionErrors'
import {
  storeTripPermanentlyDeletedFromCache,
  storeTripRestoredInCache,
  storeTripTrashedInCache,
} from './queries'

/**
 * Trash commands shared by «Mis fletes» and «Papelera». Each mutation updates the
 * shared query cache with the API result so active trips and expenses reflect the
 * change without waiting for a reload; failures return an es-CL `ActionResult`.
 */
export function useTrashCommands() {
  const queryClient = useQueryClient()

  const trashMutation = useMutation({
    mutationFn: trashTripInApi,
    onSuccess: (_data, tripId) => storeTripTrashedInCache(queryClient, tripId),
  })
  const restoreMutation = useMutation({
    mutationFn: ({ tripId }: { tripId: string; trashed: TrashedTrip }) =>
      restoreTripInApi(tripId),
    onSuccess: (restored, variables) =>
      storeTripRestoredInCache(queryClient, restored, variables.trashed),
  })
  const permanentDeleteMutation = useMutation({
    mutationFn: permanentlyDeleteTripInApi,
    onSuccess: (_data, tripId) =>
      storeTripPermanentlyDeletedFromCache(queryClient, tripId),
  })

  const trashTrip = async (tripId: string): Promise<ActionResult> => {
    try {
      await trashMutation.mutateAsync(tripId)
      return actionOk()
    } catch (error) {
      logActionFailure('Failed to trash trip in API', error)
      return { ok: false, error: actionErrorOf(error, actionMessages.deleteTrip) }
    }
  }

  const restoreTrip = async (trashed: TrashedTrip): Promise<ActionResult> => {
    try {
      await restoreMutation.mutateAsync({ tripId: trashed.id, trashed })
      return actionOk()
    } catch (error) {
      logActionFailure('Failed to restore trip in API', error)
      return { ok: false, error: actionErrorOf(error, actionMessages.restoreTrip) }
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
        error: actionErrorOf(error, actionMessages.permanentDeleteTrip),
      }
    }
  }

  return { trashTrip, restoreTrip, permanentlyDeleteTrip }
}
