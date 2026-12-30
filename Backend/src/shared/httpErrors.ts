import { randomUUID } from 'node:crypto'
import type { ErrorRequestHandler, NextFunction, Request, RequestHandler, Response } from 'express'
import { logUnhandledRequestError } from './logging.js'

/** Body of every error response, including the 404 fallback. */
export interface ErrorResponse {
  error: {
    message: string
    code?: string
  }
}

export interface MappedHttpError {
  status: number
  body: ErrorResponse
}

export type DomainErrorMapper = (error: unknown) => MappedHttpError | null

const NOT_FOUND_BODY: ErrorResponse = {
  error: { message: 'Not Found' },
}

const INTERNAL_ERROR_BODY: ErrorResponse = {
  error: { message: 'Internal Server Error' },
}

const INVALID_JSON_BODY: ErrorResponse = {
  error: { message: 'Invalid JSON' },
}

const BAD_REQUEST_BODY: ErrorResponse = {
  error: { message: 'Bad Request' },
}

const PAYLOAD_TOO_LARGE_BODY: ErrorResponse = {
  error: { message: 'Payload Too Large' },
}

const UNSUPPORTED_MEDIA_TYPE_BODY: ErrorResponse = {
  error: { message: 'Unsupported Media Type' },
}

/** Recognises the SyntaxError thrown by `express.json()` on malformed bodies. */
function isMalformedJsonError(error: unknown): boolean {
  return (
    error instanceof SyntaxError &&
    (error as SyntaxError & { type?: unknown }).type === 'entity.parse.failed'
  )
}

const BODY_PARSER_ERROR_RESPONSES = new Map<string, MappedHttpError>([
  ['entity.parse.failed', { status: 400, body: INVALID_JSON_BODY }],
  ['entity.too.large', { status: 413, body: PAYLOAD_TOO_LARGE_BODY }],
  ['parameters.too.many', { status: 413, body: PAYLOAD_TOO_LARGE_BODY }],
  ['charset.unsupported', { status: 415, body: UNSUPPORTED_MEDIA_TYPE_BODY }],
  ['encoding.unsupported', { status: 415, body: UNSUPPORTED_MEDIA_TYPE_BODY }],
  ['request.aborted', { status: 400, body: BAD_REQUEST_BODY }],
  ['request.size.invalid', { status: 400, body: BAD_REQUEST_BODY }],
  ['stream.not.readable', { status: 400, body: BAD_REQUEST_BODY }],
  ['stream.encoding.set', { status: 400, body: BAD_REQUEST_BODY }],
  ['stream.encoding.not.supported', { status: 400, body: BAD_REQUEST_BODY }],
])

function readErrorField(error: unknown, field: string): unknown {
  if (typeof error !== 'object' || error === null) return undefined
  return (error as Record<string, unknown>)[field]
}

/**
 * Maps allowlisted body-parser client errors to the existing JSON envelope.
 * Unknown errors return null so they keep the generic 500 path and logging.
 */
function mapBodyParserError(error: unknown): MappedHttpError | null {
  if (isMalformedJsonError(error)) {
    return { status: 400, body: INVALID_JSON_BODY }
  }

  const type = readErrorField(error, 'type')
  if (typeof type === 'string') {
    const mapped = BODY_PARSER_ERROR_RESPONSES.get(type)
    if (mapped !== undefined) return mapped
  }

  const expose = readErrorField(error, 'expose')
  const statusValue = readErrorField(error, 'status') ?? readErrorField(error, 'statusCode')
  if (
    typeof type === 'string' &&
    type !== '' &&
    expose === true &&
    typeof statusValue === 'number' &&
    statusValue >= 400 &&
    statusValue < 500
  ) {
    if (statusValue === 413) {
      return { status: 413, body: PAYLOAD_TOO_LARGE_BODY }
    }
    if (statusValue === 415) {
      return { status: 415, body: UNSUPPORTED_MEDIA_TYPE_BODY }
    }
    return { status: 400, body: BAD_REQUEST_BODY }
  }

  return null
}

/**
 * Terminal 404 handler: anything that reaches the end of the stack gets a JSON
 * body instead of Express' HTML default.
 */
export const notFoundHandler: RequestHandler = (_req, res) => {
  res.status(404).json(NOT_FOUND_BODY)
}

/** Safe route pattern such as `/trips` or `/trips/:id`, never the raw URL. */
function resolveRoutePattern(req: Request, res: Response): string | undefined {
  const route: unknown = (req as Request & { route?: unknown }).route
  if (typeof route !== 'object' || route === null) return undefined

  const routePath = (route as { path?: unknown }).path
  if (typeof routePath !== 'string' || routePath === '') return undefined

  const capturedBase: unknown = res.locals.routeBase
  const baseUrl =
    req.baseUrl !== ''
      ? req.baseUrl
      : typeof capturedBase === 'string'
        ? capturedBase
        : ''
  if (baseUrl === '') return routePath

  const normalizedBase = baseUrl.replace(/\/+$/u, '')
  if (routePath === '/') return normalizedBase
  return `${normalizedBase}/${routePath.replace(/^\/+/u, '')}`
}

function resolveRequestId(res: Response): string {
  const requestId: unknown = res.locals.requestId
  return typeof requestId === 'string' && requestId !== '' ? requestId : randomUUID()
}

/**
 * Builds the terminal error handler. Kept typed and parameter-complete (four
 * arguments) so Express recognises it as an error handler rather than regular
 * middleware. Domain features supply their own error mapper.
 */
export function createErrorHandler(mapDomainError?: DomainErrorMapper): ErrorRequestHandler {
  return (err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) {
      next(err)
      return
    }

    const bodyParserError = mapBodyParserError(err)
    if (bodyParserError !== null) {
      res.status(bodyParserError.status).json(bodyParserError.body)
      return
    }

    const domainError = mapDomainError?.(err) ?? null
    if (domainError !== null) {
      res.status(domainError.status).json(domainError.body)
      return
    }

    const route = resolveRoutePattern(req, res)
    logUnhandledRequestError({
      requestId: resolveRequestId(res),
      method: req.method,
      ...(route === undefined ? {} : { route }),
      status: 500,
      error: err,
    })
    res.status(500).json(INTERNAL_ERROR_BODY)
  }
}
