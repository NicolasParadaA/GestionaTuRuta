import { cn } from '../../lib/utils'

/** Icono de carga compartido; `aria-hidden` porque el texto o control que lo acompaña da el nombre. */
export function Spinner({ className }: { className?: string }) {
  return (
    <i aria-hidden="true" className={cn('pi pi-spin pi-spinner', className)} />
  )
}

/**
 * Estado de carga visible y accesible para pantallas que esperan la API. El movimiento lo apaga
 * la regla global de `prefers-reduced-motion` en `index.css`; el icono y el texto siguen visibles.
 */
export function LoadingState({ label, className }: { label: string; className?: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      className={cn(
        'flex items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white p-6 text-sm font-medium text-gray-600',
        className,
      )}
    >
      <Spinner className="text-lg text-blue-600" />
      <span>{label}</span>
    </div>
  )
}
