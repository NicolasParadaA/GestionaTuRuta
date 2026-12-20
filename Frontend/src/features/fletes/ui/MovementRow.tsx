import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { formatDayMonth, formatShortDate } from '../../../lib/date'
import { formatDecimal, formatMoney } from '../../../lib/number'
import { cn } from '../../../lib/utils'
import type { ExpenseCategory } from '../domain/expense'
import type { Movement } from '../domain/movements'

/** Icono PrimeIcons por categoría: combustible, peajes y otros. */
const categoryIconClass: Record<ExpenseCategory, string> = {
  fuel: 'pi pi-bolt',
  toll: 'pi pi-ticket',
  other: 'pi pi-receipt',
}

const desktopQuery = '(min-width: 1024px)'

/** Si el viewport es de escritorio (>= 1024 px), para fechas `DD-MM-YYYY` versus `DD-MM`. */
function useIsDesktop(): boolean {
  const [isDesktop, setIsDesktop] = useState(() => window.matchMedia(desktopQuery).matches)

  useEffect(() => {
    const media = window.matchMedia(desktopQuery)
    const update = () => setIsDesktop(media.matches)
    update()
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])

  return isDesktop
}

const rowClass =
  'flex min-h-16 w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600'

function MovementContent({ movement, locked }: { movement: Movement; locked: boolean }) {
  const isDesktop = useIsDesktop()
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

  const metaParts = [
    dateText,
    movement.route,
    liters,
    movement.needsReview ? 'Por revisar' : '',
    locked ? 'Flete terminado: solo lectura' : '',
  ].filter((part) => part !== '')
  const meta = metaParts.join(' · ')

  const iconClass = cn(
    categoryIconClass[movement.category],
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
  /** El gasto pertenece a un flete terminado y solo puede mirarse. */
  locked?: boolean
}

/**
 * Una fila de «Movimientos registrados»: carga de combustible o gasto guardado.
 *
 * La fila es un único control activo —enlace para la carga, botón para el gasto— sin controles
 * interactivos anidados. El icono depende de la categoría y el metadato incluye fecha, ruta,
 * litros cuando corresponde y «Por revisar» si el gasto está marcado.
 */
export function MovementRow({ movement, onOpenExpense, locked = false }: Props) {
  if (movement.kind === 'fuel') {
    return (
      <li>
        <Link to={`/fletes/${movement.tripId}/editar`} className={rowClass}>
          <MovementContent movement={movement} locked={false} />
        </Link>
      </li>
    )
  }

  return (
    <li>
      <button
        type="button"
        className={rowClass}
        onClick={() => onOpenExpense(movement.expenseId)}
      >
        <MovementContent movement={movement} locked={locked} />
      </button>
    </li>
  )
}
