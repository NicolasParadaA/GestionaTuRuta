import type { Request, Response } from 'express'

/** Converts Express request headers into the Web Headers expected by Better Auth. */
export function requestHeadersFromExpress(req: Request): Headers {
  const headers = new Headers()
  for (const [name, value] of Object.entries(req.headers)) {
    if (value === undefined) continue
    if (Array.isArray(value)) {
      for (const item of value) headers.append(name, item)
    } else {
      headers.set(name, value)
    }
  }
  return headers
}

function readSetCookies(headers: Headers): string[] {
  const candidate = headers as Headers & { getSetCookie?: () => string[] }
  if (typeof candidate.getSetCookie === 'function') {
    return candidate.getSetCookie()
  }
  const single = headers.get('set-cookie')
  return single === null ? [] : [single]
}

/** Forwards Better Auth Set-Cookie headers without dropping multiple cookies. */
export function forwardAuthCookies(res: Response, headers: Headers | undefined): void {
  if (headers === undefined) return
  for (const cookie of readSetCookies(headers)) {
    res.append('Set-Cookie', cookie)
  }
}
