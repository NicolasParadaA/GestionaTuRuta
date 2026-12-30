import { cn } from '../../../shared/lib/utils'
import { pendingSyncBadgeLabel } from './offlinePresentation'

/** Indicador reutilizable de un registro con cambios locales aún no sincronizados. */
export function PendingSyncBadge({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-medium whitespace-nowrap text-amber-800',
        className,
      )}
    >
      <i aria-hidden="true" className="pi pi-cloud-upload text-[10px]" />
      {pendingSyncBadgeLabel}
    </span>
  )
}
