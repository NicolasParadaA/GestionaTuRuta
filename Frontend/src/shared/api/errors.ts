/**
 * Clasificación compartida de fallos de la API y mensajes accionables en es-CL.
 *
 * Las lecturas de las pantallas usan `loadErrorMessageOf` (sin inventar estados vacíos) y las
 * escrituras devuelven un `ActionResult` tipado para que el formulario o el diálogo muestren el
 * aviso y permitan reintentar sin cerrar lo escrito.
 */

export type ErrorKind = 'offline' | 'timeout' | 'network' | 'http' | 'locked' | 'invalid'

export type ActionError = {
  kind: ErrorKind
  /** Mensaje visible para el conductor, en es-CL. */
  message: string
}

export type ActionResult<T = void> =
  | { ok: true; value: T }
  | { ok: false; error: ActionError }

/** Error de una solicitud HTTP con su clasificación de dominio. */
export class RequestError extends Error {
  readonly kind: ErrorKind
  readonly status: number | undefined

  constructor(
    kind: ErrorKind,
    message: string,
    options?: { status?: number; cause?: unknown },
  ) {
    super(message, options?.cause === undefined ? undefined : { cause: options.cause })
    this.name = 'RequestError'
    this.kind = kind
    this.status = options?.status
  }
}

const offlinePrefix = 'Sin conexión. '
const timeoutPrefix = 'La API tardó demasiado en responder. '

/** `true` cuando el navegador informa que no hay conexión a internet. */
export const isOffline = (): boolean =>
  typeof navigator !== 'undefined' && navigator.onLine === false

/** Nombre de error que produce `AbortSignal.timeout` (o un aborto de la señal de tiempo). */
const isTimeoutError = (error: unknown): boolean =>
  error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')

/** Clasifica cualquier fallo en una de las clases que entiende la interfaz. */
export function classifyError(error: unknown): ErrorKind {
  if (error instanceof RequestError) return error.kind
  if (isTimeoutError(error)) return 'timeout'
  if (error instanceof Error && error.name === 'SyntaxError') return 'invalid'
  if (isOffline()) return 'offline'
  return 'network'
}

/** Copia de conexión para los estados de carga de pantalla completa. */
export function loadErrorMessageOf(error: unknown): string {
  const kind = classifyError(error)
  if (kind === 'offline') {
    return 'Sin conexión. Revisa tu internet e inténtalo de nuevo.'
  }
  if (kind === 'timeout') {
    return 'La API tardó demasiado en responder. Revisa tu conexión e inténtalo de nuevo.'
  }
  return 'Revisa tu conexión e inténtalo de nuevo. Tus datos guardados siguen ahí.'
}

/**
 * Convierte un fallo de escritura en `ActionError` conservando la acción concreta.
 * Offline y timeout agregan su prefijo; el resto mantiene el mensaje de la operación.
 */
export function actionErrorOf(error: unknown, baseMessage: string): ActionError {
  const kind = classifyError(error)
  if (kind === 'offline') {
    return { kind, message: `${offlinePrefix}${baseMessage}` }
  }
  if (kind === 'timeout') {
    return { kind, message: `${timeoutPrefix}${baseMessage}` }
  }
  return { kind, message: baseMessage }
}

/** Éxito tipado; `value` queda `undefined` en las operaciones que no devuelven un dato. */
export const actionOk = (): ActionResult => ({ ok: true, value: undefined })

/** Diagnóstico acotado: etiqueta fija, clase y estado HTTP, nunca el payload escrito. */
export function logActionFailure(label: string, error: unknown): void {
  const kind = classifyError(error)
  const status = error instanceof RequestError ? error.status : undefined
  console.error(label, status === undefined ? kind : `${kind} (${status})`)
}
