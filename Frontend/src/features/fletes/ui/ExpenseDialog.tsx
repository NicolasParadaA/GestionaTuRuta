import { useState, type FormEvent } from 'react'
import { Button } from 'primereact/button'
import { Dialog } from 'primereact/dialog'
import { formatDate } from '../../../lib/date'
import type { Expense } from '../domain/expense'
import { tripDateOf } from '../domain/expenseOrder'
import type { Trip } from '../domain/trip'
import { ExpenseFields, expenseSelectClass } from './ExpenseFields'
import { hasExpenseContent, newExpense } from './formDrafts'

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
  onSave: (expense: Expense) => void
  onDelete?: (id: string) => void
}

/**
 * Modal «Anotar gasto en flete» (S8): se usa para crear y para editar un gasto.
 *
 * El flete es opcional —«Sin flete» conserva los gastos generales— y la categoría arranca en
 * `other` con «Por revisar» desmarcado, igual que los legados. Una fila sin fecha, concepto ni
 * monto no se guarda. Los campos se comportan como los del editor del flete para preservar sus
 * límites y validaciones.
 */
export function ExpenseDialog({ expense, trips, onCancel, onSave, onDelete }: Props) {
  const editing = expense !== null
  const [draft, setDraft] = useState<Expense>(() =>
    expense === null ? newExpense() : { ...expense },
  )

  const update = (patch: Partial<Expense>) => setDraft((current) => ({ ...current, ...patch }))

  const tripDate = tripDateOf(draft, trips)

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    // Una fila entera vacía no se guarda, igual que en el editor del flete. En edición se cancela
    // sin destruir el gasto que ya estaba guardado.
    if (!hasExpenseContent(draft)) {
      onCancel()
      return
    }

    onSave(draft)
  }

  return (
    <Dialog
      visible
      onHide={onCancel}
      modal
      dismissableMask
      closeOnEscape
      closable
      draggable={false}
      resizable={false}
      header={editing ? 'Editar gasto' : 'Anotar gasto en flete'}
      className="w-11/12 max-w-lg"
    >
      <form className="grid gap-4" onSubmit={handleSubmit} noValidate>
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
              value={draft.tripId ?? ''}
              onChange={(event) => {
                const tripId = event.currentTarget.value
                // `null` y no `''`: el dominio dice «no es de ningún flete» con `null`, y un
                // texto vacío apuntaría a un flete cuya identidad es el vacío, que no existe.
                update({ tripId: tripId === '' ? null : tripId })
              }}
            >
              <option value="">Sin flete</option>
              {trips.map((trip) => (
                <option key={trip.id} value={trip.id}>
                  {tripLabel(trip)}
                </option>
              ))}
            </select>
          </div>

          <ExpenseFields expense={draft} tripDate={tripDate} onChange={update} />
        </div>

        <div className="flex flex-col-reverse gap-2 border-t border-gray-200 pt-3 sm:flex-row sm:items-center sm:justify-between">
          {editing && onDelete !== undefined ? (
            <Button
              type="button"
              text
              severity="danger"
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
              className="min-h-12"
              onClick={onCancel}
            />
            <Button
              type="submit"
              label={editing ? 'Guardar cambios' : 'Guardar gasto'}
              className="min-h-12"
            />
          </div>
        </div>
      </form>
    </Dialog>
  )
}
