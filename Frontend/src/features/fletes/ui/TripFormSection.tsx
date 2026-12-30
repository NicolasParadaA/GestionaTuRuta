import type { ReactNode } from 'react'
import { cn } from '../../../shared/lib/utils'
import { PendingSyncBadge } from './PendingSyncBadge'

type Props = {
  title: string
  icon?: string
  meta?: ReactNode
  pending?: boolean
  children: ReactNode
  className?: string
}

/**
 * Tarjeta compartida de las secciones del formulario de flete (Datos, Combustible, Gastos y
 * Abonos): título con icono opcional, meta a la derecha y el contenido editable debajo.
 */
export function TripFormSection({
  title,
  icon,
  meta,
  pending = false,
  children,
  className,
}: Props) {
  return (
    <section
      className={cn(
        'flex min-w-0 flex-col gap-4 rounded-xl border border-gray-200 bg-white p-4 lg:p-6',
        className,
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {icon !== undefined && <i aria-hidden="true" className={cn('pi text-blue-700', icon)} />}
          <h2 className="text-base font-semibold text-gray-900">{title}</h2>
          {pending && <PendingSyncBadge />}
        </div>
        {meta}
      </div>
      {children}
    </section>
  )
}
