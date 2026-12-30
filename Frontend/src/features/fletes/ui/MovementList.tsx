import { Paginator } from 'primereact/paginator'
import type { ExpenseMovementsPage } from '../domain/expenseMovementsPage'
import type { Trip } from '../domain/trip'
import { expensePendingKey } from '../data/offlineService'
import { MovementRow } from './MovementRow'
import { expenseMovementsPaginatorTemplate } from './expenseMovementsPagination'
import { useIsDesktop } from './tripFormLayout'

type Props = {
  page: ExpenseMovementsPage
  /** Pide abrir la edición de un gasto desde su fila. */
  onOpenExpense: (expenseId: string) => void
  /** Los fletes guardados, para derivar si un gasto pertenece a uno terminado. */
  trips: readonly Trip[]
  /** Conteos por entidad del outbox local (`expense:<id>`, etc.). */
  pendingCounts: Readonly<Record<string, number>>
  /** Cambia a la página 0-based indicada por el paginador. */
  onPageChange: (page: number) => void
}

/** Lista blanca de «Movimientos registrados», paginada con PrimeReact Paginator. */
export function MovementList({
  page,
  onOpenExpense,
  trips,
  pendingCounts,
  onPageChange,
}: Props) {
  const isDesktop = useIsDesktop()

  return (
    <>
      <div className="min-w-0 rounded-md border border-gray-200 bg-white">
        <ul className="divide-y divide-gray-100">
          {page.items.map((movement) => (
            <MovementRow
              key={movement.id}
              movement={movement}
              trips={trips}
              pending={
                movement.kind === 'expense' &&
                (pendingCounts[expensePendingKey(movement.expenseId)] ?? 0) > 0
              }
              isDesktop={isDesktop}
              onOpenExpense={onOpenExpense}
            />
          ))}
        </ul>
      </div>

      {page.pageCount > 1 && (
        <Paginator
          totalRecords={page.total}
          rows={page.pageSize}
          first={page.page * page.pageSize}
          onPageChange={(event) => onPageChange(event.page)}
          role="group"
          aria-label="Paginación de Movimientos registrados"
          className="mt-2"
          template={expenseMovementsPaginatorTemplate}
        />
      )}
    </>
  )
}
