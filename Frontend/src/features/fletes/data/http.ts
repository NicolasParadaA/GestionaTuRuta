import { RequestError, classifyError } from './errors'

/** Tiempo máximo de una lectura (`GET`): holgado frente a la latencia del pooler remoto. */
export const READ_TIMEOUT_MS = 20_000
/** Tiempo máximo de una escritura (`POST`/`PUT`), que hace más de una transacción en PostgreSQL. */
export const WRITE_TIMEOUT_MS = 30_000

type RequestMode = 'read' | 'write'

const timeoutOf = (mode: RequestMode): number =>
  mode === 'read' ? READ_TIMEOUT_MS : WRITE_TIMEOUT_MS

/**
 * Envuelve `fetch` con `AbortSignal.timeout`: toda lectura vence a los 20 s y toda escritura a
 * los 30 s. Un fallo de red, un timeout o una falta de conexión se convierten en `RequestError`
 * tipado para que las pantallas distingan el motivo sin inspeccionar mensajes del navegador.
 */
export async function fetchWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit,
  mode: RequestMode,
): Promise<Response> {
  try {
    return await fetch(input, {
      ...init,
      signal: AbortSignal.timeout(timeoutOf(mode)),
    })
  } catch (error) {
    const kind = classifyError(error)
    throw new RequestError(kind, `Request failed (${kind}): ${String(input)}`, {
      cause: error,
    })
  }
}

export const fetchRead = (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> =>
  fetchWithTimeout(input, init, 'read')

export const fetchWrite = (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> =>
  fetchWithTimeout(input, init, 'write')

/**
 * Lee el cuerpo JSON preservando la tolerancia de los repositorios: un cuerpo que no es JSON se
 * clasifica como `invalid`, mientras un timeout o corte de red durante la lectura conservan su
 * clasificación.
 */
export async function readJsonPayload(
  response: Response,
  invalidMessage: string,
): Promise<unknown> {
  try {
    return await response.json()
  } catch (error) {
    const kind = classifyError(error)
    if (kind === 'timeout' || kind === 'offline' || error instanceof TypeError) {
      throw new RequestError(kind, invalidMessage, { cause: error })
    }
    throw new RequestError('invalid', invalidMessage, { cause: error })
  }
}

/** Error HTTP no exitoso como `RequestError` tipado con el estado conservado. */
export const httpRequestError = (message: string, status: number): RequestError =>
  new RequestError('http', message, { status })

/** Payload con forma inesperada como `RequestError` de tipo `invalid`. */
export const invalidPayloadError = (message: string): RequestError =>
  new RequestError('invalid', message)
