import { useState } from 'react'
import { Button } from 'primereact/button'
import type { Expense } from '../domain/expense'
import { ConfirmDialog } from '../../../shared/ui/ConfirmDialog'
import { newExpense } from './formDrafts'
import { TripExpenseRow } from './TripExpenseRow'
import { useIsDesktop } from './tripFormLayout'

/**
 * Los gastos de un flete, dentro de su editor: una tarjeta por gasto con la fecha de solo lectura
 * que sigue la fecha del viaje cuando está vacía.
 *
 * La lista que se edita acá no vive dentro del flete: son los gastos de la lista general que
 * apuntan a este viaje, y los trae la pantalla. Al guardar, el repositorio de gastos reemplaza los
 * de este flete y deja los demás como estaban.
 *
 * Eliminar un gasto pide confirmación con el `ConfirmDialog` de siempre: el gasto solo sale de la
 * lista cuando se confirma, y cancelar no toca nada.
 */

type Props = {
  expenses: readonly Expense[]
  onChange: (expenses: Expense[]) => void
  /** La identidad del flete al que pertenecen los gastos nuevos de esta lista. */
  tripId: string
  /** La fecha de entrega del flete, propuesta para los gastos sin fecha propia (S10). */
  tripDate: string
  /** Ids de gastos con cambios locales pendientes de sincronizar. */
  pendingExpenseIds?: ReadonlySet<string>
  readOnly?: boolean
}

export function TripExpenses({
  expenses,
  onChange,
  tripId,
  tripDate,
  pendingExpenseIds,
  readOnly = false,
}: Props) {
  const isDesktop = useIsDesktop()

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
    <div className="grid gap-3">
      {expenses.map((expense, index) => (
        <TripExpenseRow
          key={expense.id}
          expense={expense}
          tripDate={tripDate}
          position={index + 1}
          onChange={replaceRow}
          onDelete={setDeletingId}
          isDesktop={isDesktop}
          pending={pendingExpenseIds?.has(expense.id) ?? false}
          readOnly={readOnly}
        />
      ))}

      {/* `type="button"` no es opcional: dentro del formulario, sin tipo, agregaría el gasto y
          guardaría el flete en el mismo clic. */}
      <Button
        type="button"
        outlined
        disabled={readOnly}
        onClick={() => onChange([...expenses, newExpense(tripId)])}
        className="min-h-12 w-full gap-2 lg:min-h-10"
      >
        <i aria-hidden="true" className="pi pi-plus-circle text-xl" />
        {isDesktop ? 'Agregar gasto' : 'Agregar otro gasto'}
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
