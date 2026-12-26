import { useRef, useState } from 'react'
import { loadErrorMessageOf } from '../api/errors'

/** Forma mínima de una lectura de React Query que la pantalla necesita para mostrar el fallo. */
export type LoadErrorQuery = {
  data: unknown
  error: unknown
  isError: boolean
  refetch: () => Promise<unknown>
}

export type LoadErrorStateModel = {
  /** Hay un fallo requerido sin datos en caché (o se está reintentando ese fallo). */
  failed: boolean
  /** El reintento está en vuelo: el botón se deshabilita y muestra su spinner. */
  retrying: boolean
  /** Copia de conexión clasificada según el último fallo. */
  message: string
  /** Reintenta únicamente las lecturas que fallaron. */
  retry: () => void
}

/**
 * Estado compartido de error de carga para Inicio, Mis fletes, Mis gastos y el editor.
 *
 * Un fallo solo reemplaza la pantalla cuando esa lectura requerida no tiene datos en caché; si
 * hay datos, un refetch fallido de fondo deja los datos visibles. Mientras el reintento está en
 * vuelo se conserva el aviso y su mensaje para que el botón muestre el spinner y `aria-busy`.
 */
export function useLoadErrorState(queries: readonly LoadErrorQuery[]): LoadErrorStateModel {
  const [retryMessage, setRetryMessage] = useState<string | null>(null)
  const retryingRef = useRef(false)

  const failedQuery = queries.find((query) => query.isError && query.data === undefined)
  const failed = failedQuery !== undefined || retryMessage !== null
  const message =
    retryMessage ?? (failedQuery === undefined ? '' : loadErrorMessageOf(failedQuery.error))

  const retry = () => {
    if (retryingRef.current) return
    const failing = queries.filter((query) => query.isError && query.data === undefined)
    if (failing.length === 0) return

    retryingRef.current = true
    setRetryMessage(loadErrorMessageOf(failing[0]?.error))
    void Promise.allSettled(failing.map((query) => query.refetch())).then(() => {
      retryingRef.current = false
      setRetryMessage(null)
    })
  }

  return {
    failed,
    retrying: retryMessage !== null,
    message,
    retry,
  }
}
