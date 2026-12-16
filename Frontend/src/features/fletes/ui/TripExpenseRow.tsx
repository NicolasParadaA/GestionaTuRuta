import { Button } from 'primereact/button'
import type { Expense } from '../domain/expense'
import { ExpenseFields } from './ExpenseFields'

type Props = {
  expense: Expense
  /** La fecha del flete, que es la propuesta para los gastos que no tienen fecha propia. */
  tripDate: string
  /** La posición que el chofer ve en el rótulo del grupo: la del `legend`, «Gasto 2» y no un id. */
  position: number
  onChange: (expense: Expense) => void
  /** Pide eliminar este gasto: la confirmación la resuelve el bloque padre. */
  onDelete: (id: string) => void
}

/** Una fila de gastos dentro del editor del flete, con los casilleros compartidos de gasto. */
export function TripExpenseRow({ expense, tripDate, position, onChange, onDelete }: Props) {
  return (
    <fieldset className="grid gap-4 rounded-lg border border-gray-200 bg-gray-50 p-4">
      <legend className="px-1 text-sm font-medium text-gray-600">Gasto {position}</legend>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-x-3">
        <ExpenseFields expense={expense} tripDate={tripDate} onChange={onChange} />
      </div>

      {/* `type="button"` por la misma razón que el de agregar: dentro del formulario, un botón
          sin tipo envía el flete. */}
      <Button
        type="button"
        text
        severity="danger"
        onClick={() => onDelete(expense.id)}
        className="min-h-12 justify-self-start gap-2"
      >
        <i aria-hidden="true" className="pi pi-trash text-base" />
        Eliminar gasto {position}
      </Button>
    </fieldset>
  )
}
