/**
 * Port used when `process.env.PORT` is unset or empty.
 *
 * Override it with `PORT=4000 npm start`.
 */
const DEFAULT_PORT = 3000;

/**
 * Host used when `process.env.HOST` is unset or empty.
 *
 * Loopback by default so a stray `npm start` never exposes the API on a public
 * interface. Containers that need to accept external traffic must opt in with
 * `HOST=0.0.0.0`.
 */
const DEFAULT_HOST = '127.0.0.1';

const MIN_PORT = 1;
const MAX_PORT = 65535;

/**
 * Parses `process.env.PORT`, falling back to {@link DEFAULT_PORT} and rejecting
 * values that are not valid TCP ports instead of letting Node fail opaquely.
 */
export function resolvePort(rawPort: string | undefined): number {
  const trimmed = rawPort?.trim() ?? '';

  if (trimmed === '') {
    return DEFAULT_PORT;
  }

  const port = Number(trimmed);

  if (!Number.isInteger(port) || port < MIN_PORT || port > MAX_PORT) {
    throw new Error(`Invalid PORT "${trimmed}": expected an integer between ${MIN_PORT} and ${MAX_PORT}.`);
  }

  return port;
}

/** Host name for the listener, loopback unless `HOST` is explicitly set. */
export function resolveHost(rawHost: string | undefined): string {
  const trimmed = rawHost?.trim() ?? '';

  return trimmed === '' ? DEFAULT_HOST : trimmed;
}
