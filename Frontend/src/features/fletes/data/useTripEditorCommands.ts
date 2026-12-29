import { useRef, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router'
import { newId } from '../../../shared/lib/id'
import { isContentfulExpense, type Expense } from '../domain/expense'
import type { Trip } from '../domain/trip'
import { replaceForTripInApi } from './apiExpenseRepository'
import { createTripInApi, setTripFinishedInApi, updateTripInApi } from './apiTripRepository'
import {
  actionErrorOf,
  actionOk,
  logActionFailure,
  type ActionResult,
} from '../../../shared/api/errors'
import { actionMessages } from './actionErrors'
import { storeTripExpensesInCache, storeTripInCache } from './queries'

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

/**
 * Comandos de guardado, término y reapertura del editor de flete.
 *
 * Concentra las cuatro mutaciones, la actualización de la caché compartida, la secuencia
 * crear-vs-actualizar más reemplazo de gastos y las identidades de reintento del alta:
 *
 * - Un alta genera su identidad **una sola vez** por formulario (`createdId`). Si el flete ya se
 *   creó y falla el guardado de gastos, el reintento actualiza ese flete con los campos vigentes y
 *   repite solo sus gastos (`createdTrip`).
 * - Un flete existente se guarda con su identidad por `PUT` y luego se reemplazan sus gastos; si
 *   la API falla no se navega para no perder lo escrito.
 * - Terminar o reabrir solo informa éxito cuando la API responde; el editor conserva el estado y
 *   el diálogo abierto ante un fallo.
 *
 * Cada fallo se devuelve como `ActionResult` con su mensaje es-CL para que el formulario lo
 * muestre y permita reintentar; el diagnóstico queda en consola sin el contenido del formulario.
 */
export function useTripEditorCommands() {
  const queryClient = useQueryClient()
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
    mutationFn: createTripInApi,
    onSuccess: (created) => storeTripInCache(queryClient, created),
  })
  const updateTrip = useMutation({
    mutationFn: updateTripInApi,
    onSuccess: (updated) => storeTripInCache(queryClient, updated),
  })
  const replaceTripExpenses = useMutation({
    mutationFn: ({ tripId, expenses }: { tripId: string; expenses: readonly Expense[] }) =>
      replaceForTripInApi(tripId, expenses),
    onSuccess: (_data, variables) =>
      storeTripExpensesInCache(queryClient, variables.tripId, variables.expenses),
  })
  const setFinished = useMutation({
    mutationFn: ({ tripId, finished }: { tripId: string; finished: boolean }) =>
      setTripFinishedInApi(tripId, finished),
    onSuccess: (updated) => storeTripInCache(queryClient, updated),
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
      // Los gastos se escriben por su propio repositorio, y solo los que tienen algo escrito: la
      // fila vacía del formulario se descarta acá, antes de tocar lo guardado.
      const expensesToSave = expenses.filter(isContentfulExpense)

      // Un flete nuevo se anota con una identidad que se genera **una sola vez** por formulario.
      // Si la API falla, el formulario sigue a la vista con los valores escritos.
      if (trip === null) {
        const id = (createdId.current ??= newId())
        const built = buildTrip(id, false)
        // El `updatedAt` fijado solo aplica al POST inicial para que un timeout ambiguo reintente
        // el mismo contenido idempotente. Una vez creado el flete, si fallan los gastos, el
        // reintento hace PUT con un `updatedAt` fresco.
        const created = createdTrip.current
          ? built
          : { ...built, updatedAt: (createdUpdatedAt.current ??= built.updatedAt) }

        // Primero se crea el flete en la API; después se guardan sus gastos. Si el alta del flete
        // falla no se navega; si falla el guardado de gastos, el reintento actualiza el flete ya
        // creado con los campos vigentes y repite solo sus gastos.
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
          return { ok: false, error: actionErrorOf(error, actionMessages.saveTrip) }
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
            error: actionErrorOf(error, actionMessages.saveTripExpenses),
          }
        }
        navigate('/fletes', { replace: true })
        return actionOk()
      }

      // Una corrección se guarda con la identidad del flete abierto —nunca con una nueva— por
      // `PUT` en la API, que actualiza ese flete en vez de agregar otro. Si la actualización falla,
      // esta pantalla no vuelve a la lista: los valores escritos siguen a la vista.
      const edited = buildTrip(trip.id, trip.finished)
      try {
        await updateTrip.mutateAsync(edited)
      } catch (error) {
        logActionFailure('Failed to update trip in API', error)
        return { ok: false, error: actionErrorOf(error, actionMessages.saveTrip) }
      }

      // Los gastos de este flete se reemplazan por los que quedaron en el formulario; los de los
      // demás fletes y los que no son de ningún viaje no se tocan.
      try {
        await replaceTripExpenses.mutateAsync({
          tripId: edited.id,
          expenses: expensesToSave,
        })
      } catch (error) {
        logActionFailure('Failed to save trip expenses in API', error)
        return { ok: false, error: actionErrorOf(error, actionMessages.saveTripExpenses) }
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
        error: actionErrorOf(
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
