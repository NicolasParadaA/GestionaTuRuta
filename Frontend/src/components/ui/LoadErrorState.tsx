import { cn } from '../../lib/utils'
import { Spinner } from './LoadingSpinner'

type Props = {
  title: string
  /** Copia de conexión en es-CL ya clasificada (offline, timeout o error genérico). */
  message: string
  onRetry: () => void
  /** Mientras hay un reintento en vuelo: botón deshabilitado, `aria-busy` y spinner. */
  retrying?: boolean
  /** El editor usa `h1` como título principal; las pantallas de lista usan `h2`. */
  headingLevel?: 1 | 2
  titleId?: string
  className?: string
}

/**
 * Estado de error de carga compartido por Inicio, Mis fletes, Mis gastos y el editor del flete.
 *
 * El contenedor es `role="alert"` para que el aviso se anuncie, conserva un título visible y la
 * copia de conexión, y ofrece un botón «Reintentar» de 48 px que se deshabilita con spinner
 * mientras el reintento está en vuelo. El padre lo usa solo cuando una lectura requerida falló
 * sin datos en caché: nunca reemplaza datos ya guardados en pantalla.
 */
export function LoadErrorState({
  title,
  message,
  onRetry,
  retrying = false,
  headingLevel = 2,
  titleId,
  className,
}: Props) {
  const Heading = headingLevel === 1 ? 'h1' : 'h2'

  return (
    <div
      role="alert"
      className={cn(
        'mx-auto max-w-lg rounded-xl border border-red-200 bg-white p-6',
        className,
      )}
    >
      <Heading id={titleId} className="text-2xl font-semibold text-gray-900">
        {title}
      </Heading>
      <p className="mt-2 text-sm text-gray-600">{message}</p>
      <button
        type="button"
        disabled={retrying}
        aria-busy={retrying || undefined}
        onClick={onRetry}
        className="mt-4 inline-flex min-h-12 items-center justify-center gap-2 rounded-md border border-gray-300 bg-white px-4 text-sm font-medium text-blue-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {retrying && <Spinner className="text-base" />}
        Reintentar
      </button>
    </div>
  )
}
