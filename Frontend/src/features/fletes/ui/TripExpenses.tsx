import { useState } from 'react'
import { Button } from 'primereact/button'
import type { Expense } from '../domain/expense'
import { ConfirmDialog } from './ConfirmDialog'
import { newExpense } from './formDrafts'
import { TripExpenseRow } from './TripExpenseRow'

/**
 * Los gastos de un flete, dentro de su editor: el mismo dibujo que los abonos, con la fecha propia
 * que el artboard no dibuja.
 *
 * Desde la Historia 3b la lista que se edita acá no vive dentro del flete: son los gastos de la
 * lista general que apuntan a este viaje, y los trae la pantalla. Al guardar, el repositorio de
 * gastos reemplaza los de este flete y deja los demás como estaban.
 *
 * Una fila es un `fieldset` con su `legend` —«Gasto 1», «Gasto 2»—, que es la misma forma de los
 * abonos y por la misma razón: los rótulos «Fecha del gasto» y «Concepto del gasto» llevan el
 * «del gasto» para no volverse ambiguos con la «Fecha» del flete ni con el «Concepto del abono».
 *
 * Los campos de texto son `InputText` de PrimeReact, los mismos que usan el resto del formulario y
 * los abonos; los tres casilleros compartidos con la pantalla «Gastos» viven en `ExpenseFields`.
 */

type Props = {
  expenses: readonly Expense[]
  onChange: (expenses: Expense[]) => void
  /** La fecha del flete, que es la propuesta para los gastos que no tienen fecha propia. */
  tripDate: string
}

export function TripExpenses({ expenses, onChange, tripDate }: Props) {
  /** Reemplaza la fila que tiene esa identidad y deja las demás como están. */
  const replaceRow = (replaced: Expense) => {
    onChange(expenses.map((expense) => (expense.id === replaced.id ? replaced : expense)))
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
        <TripExpenseRow
          key={expense.id}
          expense={expense}
          tripDate={tripDate}
          position={index + 1}
          onChange={replaceRow}
          onDelete={setDeletingId}
        />
      ))}

      {/* `type="button"` no es opcional: dentro del formulario, sin tipo, agregaría el gasto y
          guardaría el flete en el mismo clic. */}
      <Button
        type="button"
        outlined
        onClick={() => onChange([...expenses, newExpense()])}
        className="min-h-12 w-full gap-md-2 text-(--blue-600) hover:text-(--blue-700)"
      >
        <i aria-hidden="true" className="pi pi-plus-circle text-xl" />
        Agregar otro gasto
      </Button>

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
