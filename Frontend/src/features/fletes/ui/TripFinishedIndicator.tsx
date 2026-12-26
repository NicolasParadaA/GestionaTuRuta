import { cn } from '../../../shared/lib/utils'

/**
 * Indicador accesible del estado persistido del flete: rojo «Sin terminar» o verde «Terminado».
 * No depende solo del color: el texto visible y el punto comparten el mismo significado.
 */
export function TripFinishedIndicator({ finished }: { finished: boolean }) {
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium',
        finished ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700',
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'h-2 w-2 shrink-0 rounded-full',
          finished ? 'bg-green-600' : 'bg-red-600',
        )}
      />
      <span>{finished ? 'Terminado' : 'Sin terminar'}</span>
    </span>
  )
}
