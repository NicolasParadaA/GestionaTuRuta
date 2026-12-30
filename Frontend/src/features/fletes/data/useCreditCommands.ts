import { useMutation } from '@tanstack/react-query'
import type { Trip } from '../domain/trip'
import {
  actionErrorOf,
  logActionFailure,
  type ActionResult,
} from '../../../shared/api/errors'
import { actionMessages, offlineActionErrorOf } from './actionErrors'
import { getDefaultOfflineFletesService } from './offlineService'

type SetCreditPaidInput = {
  tripId: string
  loadId: string
  paid: boolean
  paidAt?: string | null | undefined
}

/**
 * Comando para marcar o revertir el pago de una carga de crédito (S9). Usa el endpoint dedicado
 * del backend —permitido incluso en fletes terminados— y refleja el flete actualizado en la caché
 * compartida y el snapshot local. Offline encola `credit.paid`; el bloqueo de flete terminado no
 * aplica a esta única operación permitida sobre fletes terminados.
 */
export function useCreditCommands() {
  const service = getDefaultOfflineFletesService()

  const setCreditPaidMutation = useMutation({
    mutationFn: ({ tripId, loadId, paid, paidAt }: SetCreditPaidInput) =>
      service.setCreditPaid(tripId, loadId, paid, paidAt),
  })

  const setCreditPaid = async (
    tripId: string,
    loadId: string,
    paid: boolean,
    paidAt?: string | null,
  ): Promise<ActionResult<Trip>> => {
    try {
      const updated = await setCreditPaidMutation.mutateAsync({
        tripId,
        loadId,
        paid,
        paidAt,
      })
      return { ok: true, value: updated }
    } catch (error) {
      logActionFailure('Failed to set fuel load credit state in API', error)
      return {
        ok: false,
        error:
          offlineActionErrorOf(error) ??
          actionErrorOf(error, actionMessages.setCreditPaid),
      }
    }
  }

  return {
    settingCredit: setCreditPaidMutation.isPending,
    setCreditPaid,
  }
}
