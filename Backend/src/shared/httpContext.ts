import { randomUUID } from 'node:crypto'
import type { RequestHandler } from 'express'

/** Adds a request id, marks responses non-cacheable and hardens basic headers. */
export const requestContextMiddleware: RequestHandler = (_req, res, next) => {
  const requestId = randomUUID()
  res.locals.requestId = requestId
  res.setHeader('X-Request-Id', requestId)
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Cache-Control', 'no-store')
  next()
}

/** Records the mounted base path so error logs can report a safe route pattern. */
export function createRouteBaseMiddleware(mountPath: string): RequestHandler {
  return (_req, res, next) => {
    res.locals.routeBase = mountPath
    next()
  }
}
