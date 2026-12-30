import {
  currentSessionEpoch,
  notifyUnauthorized,
} from './sessionEvents'
import { RequestError, classifyError } from './errors'
import {
  reportHttpFailure,
  reportHttpResponse,
  reportHttpSuccess,
} from '../offline/httpReporter'

/** Tiempo máximo de una lectura (`GET`): holgado frente a la latencia del pooler remoto. */
export const READ_TIMEOUT_MS = 20_000
/** Tiempo máximo de una escritura (`POST`/`PUT`), que hace más de una transacción en PostgreSQL. */
export const WRITE_TIMEOUT_MS = 30_000

/** Opciones opcionales de una solicitud a la API (idempotencia y fetch inyectable). */
export type ApiRequestOptions = {
  idempotencyKey?: string
  fetchImpl?: typeof fetch
}

type RequestMode = 'read' | 'write'

const timeoutOf = (mode: RequestMode): number =>
  mode === 'read' ? READ_TIMEOUT_MS : WRITE_TIMEOUT_MS

/** Ruta de la solicitud, sea un string relativo, una URL o un `Request`. */
function requestPathOf(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input.split('?')[0] ?? input
  if (input instanceof URL) return input.pathname
  try {
    return new URL(input.url).pathname
  } catch {
    return input.url.split('?')[0] ?? input.url
  }
}

/** Ruta del endpoint dedicado de crédito (`/trips/:tripId/fuel-loads/:loadId/credit`). */
const creditEndpointPattern = /^\/trips\/[^/]+\/fuel-loads\/[^/]+\/credit$/

/**
 * `true` para las APIs que exigen sesión: `/trips*`, `/expenses*` y el endpoint
 * dedicado de estado de pago de créditos. `/auth/*` y `/admin/*` conservan su
 * propio tratamiento de 401.
 */
const isProtectedApi = (input: RequestInfo | URL): boolean => {
  const path = requestPathOf(input)
  return (
    path === '/trips' ||
    path.startsWith('/trips/') ||
    path === '/expenses' ||
    path.startsWith('/expenses/') ||
    creditEndpointPattern.test(path)
  )
}

function withIdempotencyKey(
  init: RequestInit,
  idempotencyKey: string | undefined,
): RequestInit {
  if (idempotencyKey === undefined || idempotencyKey.trim() === '') return init
  const headers = new Headers(init.headers)
  headers.set('Idempotency-Key', idempotencyKey)
  return { ...init, headers }
}

/**
 * Envuelve `fetch` con `AbortSignal.timeout`: toda lectura vence a los 20 s y toda escritura a
 * los 30 s. Un fallo de red, un timeout o una falta de conexión se convierten en `RequestError`
 * tipado para que las pantallas distingan el motivo sin inspeccionar mensajes del navegador.
 *
 * Cada resultado se reporta al monitor de conexión activo: 2xx y 4xx limpian el estado de
 * servidor caído, 5xx/408 lo marcan no disponible y un fallo de red/timeout marca cliente sin
 * conexión o servidor no disponible según el navegador. Un 401 en una API protegida dispara el
 * aviso de sesión vencida antes de que el repositorio convierta la respuesta en error; `/auth/*`
 * queda fuera porque su 401 es parte del contrato.
 */
export async function fetchWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit,
  mode: RequestMode,
  options: ApiRequestOptions = {},
): Promise<Response> {
  const requestEpoch = currentSessionEpoch()
  const requestInit = withIdempotencyKey(init, options.idempotencyKey)
  const fetchImpl = options.fetchImpl ?? globalThis.fetch
  let response: Response
  try {
    response = await fetchImpl(input, {
      ...requestInit,
      signal: AbortSignal.timeout(timeoutOf(mode)),
    })
  } catch (error) {
    const kind = classifyError(error)
    const requestError = new RequestError(
      kind,
      `Request failed (${kind}): ${String(input)}`,
      { cause: error },
    )
    reportHttpFailure(requestError)
    throw requestError
  }

  if (response.ok) {
    reportHttpSuccess()
  } else {
    reportHttpResponse({ status: response.status })
  }

  if (response.status === 401 && isProtectedApi(input)) {
    notifyUnauthorized(requestEpoch)
  }
  return response
}

export const fetchRead = (
  input: RequestInfo | URL,
  init: RequestInit = {},
  options: ApiRequestOptions = {},
): Promise<Response> => fetchWithTimeout(input, init, 'read', options)

export const fetchWrite = (
  input: RequestInfo | URL,
  init: RequestInit = {},
  options: ApiRequestOptions = {},
): Promise<Response> => fetchWithTimeout(input, init, 'write', options)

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
