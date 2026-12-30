import { useRef, useState, type FormEvent } from 'react'
import { Button } from 'primereact/button'
import { Dialog } from 'primereact/dialog'
import { Spinner } from '../../../shared/ui/LoadingSpinner'
import { formatDate } from '../../../shared/lib/date'
import {
  expenseCategoryErrorOf,
  isContentfulExpense,
  otherExpenseDescriptionErrorOf,
  type Expense,
} from '../domain/expense'
import { tripDeliveryDateOf } from '../domain/expenseOrder'
import { isTripLocked } from '../domain/finishedLock'
import type { Trip } from '../domain/trip'
import { ExpenseFields, expenseSelectClass } from './ExpenseFields'
import { newExpense } from './formDrafts'

/**
 * Un flete nombrado por su fecha —«Flete del 14 de junio de 2026»—, que es lo que el conductor
 * reconoce de un viaje cuando lo busca en una lista. Sin fecha es «Flete sin fecha»: el flete puede
 * guardarse sin ella, y un selector con una opción en blanco no se podría elegir.
 */
const tripLabel = (trip: Trip): string => {
  const date = formatDate(trip.date)
  return date === '' ? 'Flete sin fecha' : `Flete del ${date}`
}

type Props = {
  /** El gasto a editar, o `null` cuando el modal está en modo alta. */
  expense: Expense | null
  /** Los fletes guardados, que son las opciones del selector. */
  trips: readonly Trip[]
  onCancel: () => void
  onSave: (expense: Expense) => Promise<void>
  onDelete?: (id: string) => void
  /** Aviso de la API o de red que se muestra dentro del diálogo sin cambiar su nombre accesible. */
  errorMessage?: string | null
  /** Un gasto de un flete terminado se muestra bloqueado y sin poder guardar ni eliminar. */
  locked?: boolean
}

/**
 * Modal «Anotar gasto en flete» (S8): se usa para crear y para editar un gasto.
 *
 * Todo gasto pertenece a un flete —los gastos generales se retiraron en S8— y la categoría arranca
 * en `other` con «Por revisar» desmarcado, igual que los legados. El concepto libre se reemplazó
 * por la categoría del catálogo estático; una fila sin fecha, detalle legado ni monto no se
 * guarda. Los campos se comportan como los del editor del flete para preservar sus límites y
 * validaciones.
 */
export function ExpenseDialog({
  expense,
  trips,
  onCancel,
  onSave,
  onDelete,
  errorMessage,
  locked = false,
}: Props) {
  const editing = expense !== null
  const selectableTrips = locked ? trips : trips.filter((trip) => !isTripLocked(trip))
  const [draft, setDraft] = useState<Expense>(() => {
    if (expense !== null) return { ...expense }
    const firstTrip = locked ? trips[0] : selectableTrips[0]
    return newExpense(firstTrip?.id ?? '')
  })
  const [saving, setSaving] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const savingRef = useRef(false)

  const update = (patch: Partial<Expense>) => {
    setSubmitError(null)
    setDraft((current) => ({ ...current, ...patch }))
  }

  /** Si los fletes llegan después de abrir el modal, el primero queda elegido por defecto. */
  const firstSelectableTrip = selectableTrips[0]
  const effectiveDraft: Expense =
    !editing && draft.tripId === '' && firstSelectableTrip !== undefined
      ? { ...draft, tripId: firstSelectableTrip.id }
      : draft

  const tripDate = tripDeliveryDateOf(effectiveDraft, trips)

  const handleCancel = () => {
    if (savingRef.current) return
    onCancel()
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (locked || savingRef.current) return

    // Una fila entera vacía no se guarda, igual que en el editor del flete. En edición se cancela
    // sin destruir el gasto que ya estaba guardado.
    const contentful = isContentfulExpense(effectiveDraft)
    if (!contentful && !editing) {
      onCancel()
      return
    }
    if (effectiveDraft.tripId === '') {
      setSubmitError('Selecciona un flete para guardar el gasto.')
      return
    }
    const categoryError = expenseCategoryErrorOf(effectiveDraft)
    if (categoryError !== null) {
      setSubmitError(categoryError)
      const field = document.getElementById(`${effectiveDraft.id}-category`)
      if (field instanceof HTMLElement) field.focus()
      return
    }
    const descriptionError = otherExpenseDescriptionErrorOf(effectiveDraft)
    if (descriptionError !== null) {
      setSubmitError(descriptionError)
      const field = document.getElementById(`${effectiveDraft.id}-concept`)
      if (field instanceof HTMLElement) field.focus()
      return
    }
    if (!contentful) {
      onCancel()
      return
    }

    savingRef.current = true
    setSaving(true)
    try {
      await onSave(effectiveDraft)
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  return (
    <Dialog
      visible
      onHide={handleCancel}
      modal
      dismissableMask
      closeOnEscape
      closable
      draggable={false}
      resizable={false}
      header={editing ? 'Editar gasto' : 'Anotar gasto en flete'}
      className="w-11/12 max-w-lg"
    >
      <form className="grid gap-4" onSubmit={handleSubmit} noValidate aria-busy={saving || undefined}>
        {errorMessage !== undefined && errorMessage !== null && errorMessage !== '' && (
          <p
            role="alert"
            className="m-0 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800"
          >
            {errorMessage}
          </p>
        )}
        {locked && (
          <p className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
            Este gasto pertenece a un flete terminado. Reabre el flete para editarlo o eliminarlo.
          </p>
        )}
        {submitError !== null && (
          <p
            role="alert"
            className="m-0 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800"
          >
            {submitError}
          </p>
        )}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="grid gap-2">
            <label
              htmlFor={`${draft.id}-trip`}
              className="text-sm leading-none font-medium text-gray-900"
            >
              Flete
            </label>
            <select
              id={`${draft.id}-trip`}
              className={expenseSelectClass}
              value={effectiveDraft.tripId}
              disabled={locked || saving}
              onChange={(event) => update({ tripId: event.currentTarget.value })}
            >
              {effectiveDraft.tripId === '' && (
                <option value="">
                  {selectableTrips.length === 0 ? 'No hay fletes disponibles' : 'Selecciona un flete'}
                </option>
              )}
              {selectableTrips.map((trip) => (
                <option key={trip.id} value={trip.id}>
                  {tripLabel(trip)}
                </option>
              ))}
            </select>
          </div>

          <ExpenseFields
            expense={effectiveDraft}
            tripDate={tripDate}
            onChange={update}
            readOnly={locked}
          />
        </div>

        <div className="flex flex-col-reverse gap-2 border-t border-gray-200 pt-3 sm:flex-row sm:items-center sm:justify-between">
          {editing && onDelete !== undefined ? (
            <Button
              type="button"
              text
              severity="danger"
              disabled={saving || locked}
              onClick={() => onDelete(draft.id)}
              className="min-h-12 justify-center gap-2 sm:justify-start"
            >
              <i aria-hidden="true" className="pi pi-trash text-base" />
              Eliminar gasto
            </Button>
          ) : (
            <span className="hidden sm:block" />
          )}

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button
              type="button"
              label="Cancelar"
              severity="secondary"
              outlined
              disabled={saving}
              className="min-h-12"
              onClick={handleCancel}
            />
            <Button
              type="submit"
              disabled={saving || locked}
              aria-busy={saving || undefined}
              className="inline-flex min-h-12 items-center justify-center gap-2"
            >
              {saving && <Spinner className="text-base" />}
              <span>{editing ? 'Guardar cambios' : 'Guardar gasto'}</span>
            </Button>
          </div>
        </div>
      </form>
    </Dialog>
  )
}
