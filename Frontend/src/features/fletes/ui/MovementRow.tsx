import { Link } from 'react-router'
import { formatDayMonth, formatShortDate } from '../../../shared/lib/date'
import { formatDecimal, formatMoney } from '../../../shared/lib/number'
import { cn } from '../../../shared/lib/utils'
import type { ExpenseCategoryValue } from '../domain/expense'
import { isExpenseLockedByFinishedTrip } from '../domain/finishedLock'
import { fuelPaymentMethodLabels, missingFuelPaymentMethodLabel } from '../domain/fuelLoad'
import type { Movement } from '../domain/movements'
import type { Trip } from '../domain/trip'
import { PendingSyncBadge } from './PendingSyncBadge'

/** Icono PrimeIcons por categoría de gasto y para las cargas de combustible. */
const categoryIconClass: Record<ExpenseCategoryValue, string> = {
  fuel: 'pi pi-bolt',
  toll: 'pi pi-ticket',
  parts: 'pi pi-wrench',
  food: 'pi pi-shopping-bag',
  fares: 'pi pi-car',
  other: 'pi pi-receipt',
}

const rowClass =
  'flex min-h-16 w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600'

function MovementContent({
  movement,
  locked,
  pending,
  isDesktop,
}: {
  movement: Movement
  locked: boolean
  pending: boolean
  isDesktop: boolean
}) {
  const dateText =
    movement.date === ''
      ? ''
      : isDesktop
        ? formatShortDate(movement.date)
        : formatDayMonth(movement.date)

  const liters =
    movement.kind === 'fuel' && movement.liters !== null
      ? `${formatDecimal(movement.liters)} L`
      : ''

  const paymentMethod =
    movement.kind === 'fuel'
      ? movement.paymentMethod === null
        ? missingFuelPaymentMethodLabel
        : fuelPaymentMethodLabels[movement.paymentMethod]
      : ''

  const metaParts = [
    dateText,
    movement.route,
    liters,
    paymentMethod,
    movement.needsReview ? 'Por revisar' : '',
    locked ? 'Flete terminado: solo lectura' : '',
  ].filter((part) => part !== '')
  const meta = metaParts.join(' · ')

  const iconClass = cn(
    movement.kind === 'fuel' ? 'pi pi-bolt' : categoryIconClass[movement.category],
    'shrink-0 text-base',
    movement.needsReview ? 'text-amber-700' : 'text-blue-600',
  )

  return (
    <>
      <span className="flex min-w-0 items-center gap-2">
        <i aria-hidden="true" className={iconClass} />
        <span className="flex min-w-0 flex-col">
          <span className="truncate text-sm font-semibold text-gray-900">{movement.title}</span>
          {meta !== '' && (
            <span
              className={cn(
                'text-xs font-medium tabular-nums',
                movement.needsReview ? 'text-amber-700' : 'text-gray-500',
              )}
            >
              {meta}
            </span>
          )}
          {pending && <PendingSyncBadge className="mt-1 self-start" />}
        </span>
      </span>
      <span
        className={cn(
          'shrink-0 tabular-nums',
          movement.amount === null
            ? 'text-xs font-medium text-gray-500'
            : 'font-mono text-sm font-medium text-gray-900',
        )}
      >
        {movement.amount === null ? 'Por completar' : formatMoney(movement.amount)}
      </span>
    </>
  )
}

type Props = {
  movement: Movement
  /** Pide abrir la edición del gasto; la fila de combustible navega al flete asociado. */
  onOpenExpense: (expenseId: string) => void
  /** Los fletes guardados, para saber si el gasto pertenece a uno terminado. */
  trips: readonly Trip[]
  /** Si el gasto tiene cambios locales pendientes de sincronizar. */
  pending: boolean
  /** Si la pantalla está en escritorio; lo resuelve la lista una vez para todas las filas. */
  isDesktop: boolean
}

/**
 * Una fila de «Movimientos registrados»: carga de combustible o gasto guardado.
 *
 * La fila es un único control activo —enlace para la carga, botón para el gasto— sin controles
 * interactivos anidados. El icono depende de la categoría y el metadato incluye fecha, ruta,
 * litros y método de pago cuando corresponde, y «Por revisar» si el gasto está marcado. Un gasto
 * de un flete terminado usa la regla de dominio para mostrarse como solo lectura.
 */
export function MovementRow({
  movement,
  onOpenExpense,
  trips,
  pending,
  isDesktop,
}: Props) {
  if (movement.kind === 'fuel') {
    return (
      <li>
        <Link to={`/fletes/${movement.tripId}/editar`} className={rowClass}>
          <MovementContent
            movement={movement}
            locked={false}
            pending={false}
            isDesktop={isDesktop}
          />
        </Link>
      </li>
    )
  }

  const locked = isExpenseLockedByFinishedTrip(movement, trips)
  return (
    <li>
      <button
        type="button"
        className={rowClass}
        onClick={() => onOpenExpense(movement.expenseId)}
      >
        <MovementContent
          movement={movement}
          locked={locked}
          pending={pending}
          isDesktop={isDesktop}
        />
      </button>
    </li>
  )
}
