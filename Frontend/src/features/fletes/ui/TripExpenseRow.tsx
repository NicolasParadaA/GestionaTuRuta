import { Button } from 'primereact/button'
import { effectiveDateOf, formatShortDate } from '../../../shared/lib/date'
import type { Expense } from '../domain/expense'
import { ExpenseFields } from './ExpenseFields'
import { PendingSyncBadge } from './PendingSyncBadge'

type Props = {
  expense: Expense
  /** La fecha del flete, que es la propuesta para los gastos que no tienen fecha propia. */
  tripDate: string
  /** La posición que el chofer ve en el rótulo del grupo: la del `legend`, «Gasto 2» y no un id. */
  position: number
  onChange: (expense: Expense) => void
  /** Pide eliminar este gasto: la confirmación la resuelve el bloque padre. */
  onDelete: (id: string) => void
  /** Si el editor está en escritorio; lo resuelve la lista una vez para todas las filas. */
  isDesktop: boolean
  /** Si el gasto tiene cambios locales pendientes de sincronizar. */
  pending?: boolean
  readOnly?: boolean
}

/**
 * Una fila de gastos dentro del editor del flete, con los casilleros compartidos de gasto.
 *
 * En móvil es una tarjeta con etiquetas visibles y la fecha de solo lectura; en escritorio es una
 * fila condensada cuyo título lleva la fecha efectiva `DD-MM-YYYY`, con los campos nombrados por
 * `aria-label`. La fecha propia guardada se conserva; la vacía sigue la fecha del flete.
 */
export function TripExpenseRow({
  expense,
  tripDate,
  position,
  onChange,
  onDelete,
  isDesktop,
  pending = false,
  readOnly = false,
}: Props) {
  const dateLabel = formatShortDate(effectiveDateOf(expense.date, tripDate))
  const desktopTitle =
    dateLabel === '' ? `Gasto ${position}` : `Gasto ${position} · ${dateLabel}`

  return (
    <fieldset
      aria-label={`Gasto ${position}`}
      className="grid gap-3 rounded-lg border border-gray-200 bg-gray-50 p-3 lg:gap-2 lg:p-2"
    >

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-gray-600">
            {isDesktop ? desktopTitle : `Gasto ${position}`}
          </span>
          {pending && <PendingSyncBadge />}
        </div>
        {/* `type="button"` por la misma razón que el de agregar: dentro del formulario, un botón
            sin tipo envía el flete. */}
        <Button
          type="button"
          text
          severity="danger"
          aria-label={`Eliminar gasto ${position}`}
          disabled={readOnly}
          onClick={() => onDelete(expense.id)}
          className="min-h-12 gap-1 px-2 lg:min-h-8"
        >
          <i aria-hidden="true" className="pi pi-trash text-base" />
          {!isDesktop && <span className="text-xs">Eliminar gasto {position}</span>}
        </Button>
      </div>

      <div className={isDesktop ? 'grid gap-2' : 'grid grid-cols-2 gap-3'}>
        <ExpenseFields
          expense={expense}
          tripDate={tripDate}
          onChange={onChange}
          variant={isDesktop ? 'trip-desktop' : 'trip-mobile'}
          readOnly={readOnly}
        />
      </div>
    </fieldset>
  )
}
