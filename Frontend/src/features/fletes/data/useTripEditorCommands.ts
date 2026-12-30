import { useRef, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { useNavigate } from 'react-router'
import { newId } from '../../../shared/lib/id'
import { isContentfulExpense, type Expense } from '../domain/expense'
import type { Trip } from '../domain/trip'
import {
  actionErrorOf,
  actionOk,
  logActionFailure,
  type ActionError,
  type ActionResult,
} from '../../../shared/api/errors'
import {
  actionMessages,
  offlineActionErrorOf,
} from './actionErrors'
import { getDefaultOfflineFletesService } from './offlineService'

type SaveTripInput = {
  /** El flete abierto, o `null` en un alta. */
  trip: Trip | null
  /** Arma el `Trip` con los valores vigentes del formulario y la identidad que corresponde. */
  buildTrip: (id: string, finished: boolean) => Trip
  /** Los gastos del formulario, incluida la fila vacía que se descarta al guardar. */
  expenses: readonly Expense[]
  /** Si se navega a «Mis fletes» al terminar; el cierre inmediato guarda sin salir del editor. */
  navigateAfterSave?: boolean
}

const tripActionErrorOf = (error: unknown, baseMessage: string): ActionError =>
  offlineActionErrorOf(error) ?? actionErrorOf(error, baseMessage)

/**
 * Comandos de guardado, término y reapertura del editor de flete.
 *
 * En línea con la cola vacía conserva exactamente el flujo anterior contra la API; sin red o
 * con cambios pendientes aplica el cambio en el espejo local, lo encola FIFO y dispara la
 * sincronización. Un fallo de conectividad durante la escritura online también cae al espejo
 * local de forma idempotente. Las validaciones y el bloqueo de flete terminado se aplican antes
 * de encolar y se devuelven como `ActionResult`.
 */
export function useTripEditorCommands() {
  const service = getDefaultOfflineFletesService()
  const navigate = useNavigate()
  const createdId = useRef<string | null>(null)
  // El alta conserva también su marca de guardado entre reintentos: la API idempotente compara
  // el contenido completo del mismo id, así que un timeout ambiguo reintenta idéntico en vez de
  // responder 409 porque cambió el `updatedAt` generado al enviar.
  const createdUpdatedAt = useRef<string | null>(null)
  const createdTrip = useRef(false)
  const [saving, setSaving] = useState(false)
  const savingRef = useRef(false)

  const createTrip = useMutation({
    mutationFn: (trip: Trip) => service.createTrip(trip),
  })
  const updateTrip = useMutation({
    mutationFn: (trip: Trip) => service.updateTrip(trip),
  })
  const replaceTripExpenses = useMutation({
    mutationFn: ({ tripId, expenses }: { tripId: string; expenses: readonly Expense[] }) =>
      service.replaceTripExpenses(tripId, expenses),
  })
  const setFinished = useMutation({
    mutationFn: ({ tripId, finished }: { tripId: string; finished: boolean }) =>
      service.setTripFinished(tripId, finished),
  })

  const saveTrip = async ({
    trip,
    buildTrip,
    expenses,
    navigateAfterSave = true,
  }: SaveTripInput): Promise<ActionResult> => {
    if (savingRef.current) return actionOk()
    savingRef.current = true
    setSaving(true)

    try {
      const expensesToSave = expenses.filter(isContentfulExpense)

      if (trip === null) {
        const id = (createdId.current ??= newId())
        const built = buildTrip(id, false)
        const created = createdTrip.current
          ? built
          : { ...built, updatedAt: (createdUpdatedAt.current ??= built.updatedAt) }

        try {
          if (createdTrip.current) {
            await updateTrip.mutateAsync(created)
          } else {
            await createTrip.mutateAsync(created)
            createdTrip.current = true
            createdUpdatedAt.current = null
          }
        } catch (error) {
          logActionFailure('Failed to create trip in API', error)
          return { ok: false, error: tripActionErrorOf(error, actionMessages.saveTrip) }
        }
        try {
          await replaceTripExpenses.mutateAsync({
            tripId: id,
            expenses: expensesToSave,
          })
        } catch (error) {
          logActionFailure('Failed to save trip expenses in API', error)
          return {
            ok: false,
            error: tripActionErrorOf(error, actionMessages.saveTripExpenses),
          }
        }
        navigate('/fletes', { replace: true })
        return actionOk()
      }

      const edited = buildTrip(trip.id, trip.finished)
      try {
        await updateTrip.mutateAsync(edited)
      } catch (error) {
        logActionFailure('Failed to update trip in API', error)
        return { ok: false, error: tripActionErrorOf(error, actionMessages.saveTrip) }
      }

      try {
        await replaceTripExpenses.mutateAsync({
          tripId: edited.id,
          expenses: expensesToSave,
        })
      } catch (error) {
        logActionFailure('Failed to save trip expenses in API', error)
        return {
          ok: false,
          error: tripActionErrorOf(error, actionMessages.saveTripExpenses),
        }
      }
      if (navigateAfterSave) navigate('/fletes', { replace: true })
      return actionOk()
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  const setTripFinished = async (
    tripId: string,
    finished: boolean,
  ): Promise<ActionResult<Trip>> => {
    try {
      const updated = await setFinished.mutateAsync({ tripId, finished })
      return { ok: true, value: updated }
    } catch (error) {
      logActionFailure('Failed to set trip finished state in API', error)
      return {
        ok: false,
        error: tripActionErrorOf(
          error,
          finished ? actionMessages.finishTrip : actionMessages.reopenTrip,
        ),
      }
    }
  }

  return {
    saving,
    finishing: setFinished.isPending,
    saveTrip,
    finishTrip: (tripId: string) => setTripFinished(tripId, true),
    reopenTrip: (tripId: string) => setTripFinished(tripId, false),
  }
}
