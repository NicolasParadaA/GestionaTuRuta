import type { Movement } from '../domain/movements'
import type { Trip } from '../domain/trip'
import { MovementRow } from './MovementRow'
import { useIsDesktop } from './tripFormLayout'

type Props = {
  movements: readonly Movement[]
  /** Pide abrir la edición de un gasto desde su fila. */
  onOpenExpense: (expenseId: string) => void
  /** Los fletes guardados, para derivar si un gasto pertenece a uno terminado. */
  trips: readonly Trip[]
}

/** Lista blanca de «Movimientos registrados», con una fila por carga o gasto. */
export function MovementList({ movements, onOpenExpense, trips }: Props) {
  const isDesktop = useIsDesktop()

  return (
    <div className="rounded-md border border-gray-200 bg-white">
      <ul className="divide-y divide-gray-100">
        {movements.map((movement) => (
          <MovementRow
            key={movement.id}
            movement={movement}
            trips={trips}
            isDesktop={isDesktop}
            onOpenExpense={onOpenExpense}
          />
        ))}
      </ul>
    </div>
  )
}
