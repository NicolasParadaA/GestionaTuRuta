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

const DEFAULT_SHUTDOWN_DRAIN_MS = 10000;
const MIN_SHUTDOWN_DRAIN_MS = 0;
const MAX_SHUTDOWN_DRAIN_MS = 120000;

const DEFAULT_READINESS_TIMEOUT_MS = 2000;
const MIN_READINESS_TIMEOUT_MS = 1;
const MAX_READINESS_TIMEOUT_MS = 60000;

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

function resolveBoundedInteger(
  rawValue: string | undefined,
  name: string,
  defaultValue: number,
  min: number,
  max: number,
): number {
  const trimmed = rawValue?.trim() ?? '';

  if (trimmed === '') return defaultValue;

  const value = Number(trimmed);

  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`Invalid ${name} "${trimmed}": expected an integer between ${min} and ${max}.`);
  }

  return value;
}

/** Milliseconds to wait for in-flight requests before forcing connection close. */
export function resolveShutdownDrainMs(rawValue: string | undefined): number {
  return resolveBoundedInteger(
    rawValue,
    'SHUTDOWN_DRAIN_MS',
    DEFAULT_SHUTDOWN_DRAIN_MS,
    MIN_SHUTDOWN_DRAIN_MS,
    MAX_SHUTDOWN_DRAIN_MS,
  );
}

/** Milliseconds allowed for the readiness database probe. */
export function resolveReadinessTimeoutMs(rawValue: string | undefined): number {
  return resolveBoundedInteger(
    rawValue,
    'READINESS_TIMEOUT_MS',
    DEFAULT_READINESS_TIMEOUT_MS,
    MIN_READINESS_TIMEOUT_MS,
    MAX_READINESS_TIMEOUT_MS,
  );
}
