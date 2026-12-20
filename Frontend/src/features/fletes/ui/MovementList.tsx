import type { Movement } from '../domain/movements'
import { MovementRow } from './MovementRow'

type Props = {
  movements: readonly Movement[]
  /** Pide abrir la edición de un gasto desde su fila. */
  onOpenExpense: (expenseId: string) => void
  /** Gastos asignados a un flete terminado: se abren en modo protegido. */
  lockedExpenseIds: ReadonlySet<string>
}

/** Lista blanca de «Movimientos registrados», con una fila por carga o gasto. */
export function MovementList({ movements, onOpenExpense, lockedExpenseIds }: Props) {
  return (
    <div className="rounded-md border border-gray-200 bg-white">
      <ul className="divide-y divide-gray-100">
        {movements.map((movement) => (
          <MovementRow
            key={movement.id}
            movement={movement}
            locked={movement.kind === 'expense' && lockedExpenseIds.has(movement.expenseId)}
            onOpenExpense={onOpenExpense}
          />
        ))}
      </ul>
    </div>
  )
}
