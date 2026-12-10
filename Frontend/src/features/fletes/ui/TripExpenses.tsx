/**
 * Los gastos de un flete, dentro de su editor: el mismo dibujo que los abonos, con la fecha propia
 * que el artboard no dibuja.
 *
 * Una fila es un `fieldset` con su `legend` —«Gasto 1», «Gasto 2»—, que es la misma forma de los
 * abonos y por la misma razón: los rótulos «Fecha del gasto» y «Concepto del gasto» llevan el
 * «del gasto» para no volverse ambiguos con la «Fecha» del flete ni con el «Concepto del abono».
 */

import { useState } from 'react'
import { CirclePlus, Trash2 } from 'lucide-react'
import { newId } from '../../../lib/id'
import { formatDecimal, parseDecimal } from '../../../lib/number'
import type { Expense } from '../domain/expense'
import { ConfirmDialog } from './ConfirmDialog'
import { fieldControl, fieldLabel, fieldWrapper } from './fieldStyles'

type Props = {
  expenses: readonly Expense[]
  onChange: (expenses: Expense[]) => void
}

/** Un gasto vacío: la fila que un flete sin gastos muestra al abrirse. */
export function newExpense(): Expense {
  return { id: newId(), date: '', concept: '', amount: null }
}

/** Mismo tope que el concepto del abono: corta el párrafo que se pegó por error, no lo que se escribe. */
const conceptLimit = 120

export function TripExpenses({ expenses, onChange }: Props) {
  /** Reemplaza un dato del gasto que se está escribiendo y deja los demás como están. */
  const update = (id: string, patch: Partial<Expense>) => {
    onChange(expenses.map((expense) => (expense.id === id ? { ...expense, ...patch } : expense)))
  }

  /** El gasto cuya eliminación está a la espera de confirmación; `null` cuando no hay ninguna. */
  const [deletingId, setDeletingId] = useState<string | null>(null)

  /** La posición que el chofer ve en el rótulo del grupo: la del `legend`, «Gasto 2» y no un id. */
  const deletingPosition = expenses.findIndex((expense) => expense.id === deletingId) + 1

  /** Confirmación aceptada: sale de la lista ese gasto y solo ese. */
  const confirmDelete = () => {
    onChange(expenses.filter((expense) => expense.id !== deletingId))
    setDeletingId(null)
  }

  return (
    <div className="grid gap-md-3">
      <h2 className="text-title-medium text-on-surface">Gastos del flete</h2>
      <p className="text-body-medium text-on-surface-variant">
        Lo que gastaste en este viaje: peajes, pensión, lo que sea. Si todavía no sabes cuánto,
        déjalo por completar.
      </p>

      {expenses.map((expense, index) => (
        <fieldset
          key={expense.id}
          className="grid gap-md-4 rounded-md border border-outline-variant p-md-4"
        >
          <legend className="px-md-1 text-label-large text-on-surface-variant">
            Gasto {index + 1}
          </legend>

          <div className="grid grid-cols-1 gap-md-4 sm:grid-cols-2 sm:gap-x-md-3">
            <div className={fieldWrapper}>
              <label htmlFor={`${expense.id}-date`} className={fieldLabel}>
                Fecha del gasto
              </label>
              <input
                id={`${expense.id}-date`}
                type="date"
                defaultValue={expense.date}
                onChange={(event) => update(expense.id, { date: event.currentTarget.value })}
                className={fieldControl}
              />
            </div>

            <div className={fieldWrapper}>
              <label htmlFor={`${expense.id}-concept`} className={fieldLabel}>
                Concepto del gasto
              </label>
              <input
                id={`${expense.id}-concept`}
                type="text"
                maxLength={conceptLimit}
                spellCheck={false}
                placeholder="Peaje, pensión…"
                defaultValue={expense.concept}
                onChange={(event) => update(expense.id, { concept: event.currentTarget.value })}
                className={fieldControl}
              />
            </div>

            <div className={fieldWrapper}>
              <label htmlFor={`${expense.id}-amount`} className={fieldLabel}>
                Monto del gasto (CLP)
              </label>
              <input
                id={`${expense.id}-amount`}
                type="text"
                inputMode="numeric"
                placeholder="Por completar"
                defaultValue={expense.amount === null ? '' : formatDecimal(expense.amount)}
                onChange={(event) =>
                  update(expense.id, { amount: parseDecimal(event.currentTarget.value) })
                }
                className={fieldControl}
              />
            </div>
          </div>

          {/* `type="button"` por la misma razón que el de agregar: dentro del formulario, un botón
              sin tipo envía el flete. */}
          <button
            type="button"
            onClick={() => setDeletingId(expense.id)}
            className="inline-flex min-h-md-12 items-center gap-md-2 justify-self-start rounded-full px-md-2 text-label-large text-error"
          >
            <Trash2 aria-hidden="true" className="size-4" />
            Eliminar gasto {index + 1}
          </button>
        </fieldset>
      ))}

      {/* `type="button"` no es opcional: dentro del formulario, sin tipo, agregaría el gasto y
          guardaría el flete en el mismo clic. */}
      <button
        type="button"
        onClick={() => onChange([...expenses, newExpense()])}
        className="inline-flex min-h-md-12 w-full items-center justify-center gap-md-2 rounded-full border border-outline px-md-6 text-title-medium text-primary"
      >
        <CirclePlus aria-hidden="true" size={20} />
        Agregar otro gasto
      </button>

      <ConfirmDialog
        open={deletingId !== null}
        title={`¿Eliminar Gasto ${deletingPosition}?`}
        description="Se quita solo de este flete. Los demás gastos, los abonos y los datos del viaje quedan como están."
        confirmLabel="Sí, eliminar gasto"
        onConfirm={confirmDelete}
        onCancel={() => setDeletingId(null)}
      />
    </div>
  )
}
