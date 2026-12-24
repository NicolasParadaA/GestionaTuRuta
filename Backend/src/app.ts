import { randomUUID } from 'node:crypto';
import express, {
  type ErrorRequestHandler,
  type Express,
  type NextFunction,
  type Request,
  type RequestHandler,
  type Response,
} from 'express';
import { sql } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { parseAuthEnv } from './auth/config.js';
import { createMailer, type Mailer } from './auth/mailer.js';
import { createAuthMiddleware, createRequireAuth } from './auth/routes.js';
import { createAuth } from './auth/server.js';
import { resolveReadinessTimeoutMs } from './config.js';
import { logReadinessFailure, logUnhandledRequestError } from './logging.js';
import {
  ExpenseTripConflictError,
  TripAlreadyExistsError,
  TripFinishedError,
  TripNotFoundError,
} from './features/fletes/domainErrors.js';
import { createExpenseRouter, createTripExpenseRouter } from './features/fletes/expenseRoutes.js';
import { createTripRouter } from './features/fletes/tripRoutes.js';
import {
  createAdminUsersRouter,
  createRequireAdmin,
} from './features/users/adminUsersRoutes.js';

/** Body of `GET /health`. */
interface HealthResponse {
  status: 'ok';
}

/** Body of `GET /ready`. */
interface ReadinessResponse {
  status: 'ready' | 'not ready';
}

/** Body of every error response, including the 404 fallback. */
interface ErrorResponse {
  error: {
    message: string;
  };
}

const HEALTH_BODY: HealthResponse = { status: 'ok' };

const READY_BODY: ReadinessResponse = { status: 'ready' };

const NOT_READY_BODY: ReadinessResponse = { status: 'not ready' };

const NOT_FOUND_BODY: ErrorResponse = {
  error: { message: 'Not Found' },
};

const INTERNAL_ERROR_BODY: ErrorResponse = {
  error: { message: 'Internal Server Error' },
};

const INVALID_JSON_BODY: ErrorResponse = {
  error: { message: 'Invalid JSON' },
};

const BAD_REQUEST_BODY: ErrorResponse = {
  error: { message: 'Bad Request' },
};

const PAYLOAD_TOO_LARGE_BODY: ErrorResponse = {
  error: { message: 'Payload Too Large' },
};

const UNSUPPORTED_MEDIA_TYPE_BODY: ErrorResponse = {
  error: { message: 'Unsupported Media Type' },
};

const TRIP_FINISHED_BODY: ErrorResponse = {
  error: { message: 'Trip is finished' },
};

const TRIP_NOT_FOUND_BODY: ErrorResponse = {
  error: { message: 'Trip not found' },
};

const TRIP_ALREADY_EXISTS_BODY: ErrorResponse = {
  error: { message: 'Trip already exists' },
};

const EXPENSE_TRIP_CONFLICT_BODY: ErrorResponse = {
  error: { message: 'Expense id belongs to another trip' },
};

/** Recognises the SyntaxError thrown by `express.json()` on malformed bodies. */
function isMalformedJsonError(error: unknown): boolean {
  return (
    error instanceof SyntaxError &&
    (error as SyntaxError & { type?: unknown }).type === 'entity.parse.failed'
  );
}

interface MappedHttpError {
  status: number;
  body: ErrorResponse;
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
]);

function readErrorField(error: unknown, field: string): unknown {
  if (typeof error !== 'object' || error === null) return undefined;
  return (error as Record<string, unknown>)[field];
}

/**
 * Maps allowlisted body-parser client errors to the existing JSON envelope.
 * Unknown errors return null so they keep the generic 500 path and logging.
 */
function mapBodyParserError(error: unknown): MappedHttpError | null {
  if (isMalformedJsonError(error)) {
    return { status: 400, body: INVALID_JSON_BODY };
  }

  const type = readErrorField(error, 'type');
  if (typeof type === 'string') {
    const mapped = BODY_PARSER_ERROR_RESPONSES.get(type);
    if (mapped !== undefined) return mapped;
  }

  const expose = readErrorField(error, 'expose');
  const statusValue = readErrorField(error, 'status') ?? readErrorField(error, 'statusCode');
  if (
    typeof type === 'string' &&
    type !== '' &&
    expose === true &&
    typeof statusValue === 'number' &&
    statusValue >= 400 &&
    statusValue < 500
  ) {
    if (statusValue === 413) {
      return { status: 413, body: PAYLOAD_TOO_LARGE_BODY };
    }
    if (statusValue === 415) {
      return { status: 415, body: UNSUPPORTED_MEDIA_TYPE_BODY };
    }
    return { status: 400, body: BAD_REQUEST_BODY };
  }

  return null;
}

/**
 * Terminal 404 handler: anything that reaches the end of the stack gets a JSON
 * body instead of Express' HTML default.
 */
const notFoundHandler: RequestHandler = (_req, res) => {
  res.status(404).json(NOT_FOUND_BODY);
};

/** Safe route pattern such as `/trips` or `/trips/:id`, never the raw URL. */
function resolveRoutePattern(req: Request, res: Response): string | undefined {
  const route: unknown = (req as Request & { route?: unknown }).route;
  if (typeof route !== 'object' || route === null) return undefined;

  const routePath = (route as { path?: unknown }).path;
  if (typeof routePath !== 'string' || routePath === '') return undefined;

  const capturedBase: unknown = res.locals.routeBase;
  const baseUrl =
    req.baseUrl !== ''
      ? req.baseUrl
      : typeof capturedBase === 'string'
        ? capturedBase
        : '';
  if (baseUrl === '') return routePath;

  const normalizedBase = baseUrl.replace(/\/+$/u, '');
  if (routePath === '/') return normalizedBase;
  return `${normalizedBase}/${routePath.replace(/^\/+/u, '')}`;
}

function resolveRequestId(res: Response): string {
  const requestId: unknown = res.locals.requestId;
  return typeof requestId === 'string' && requestId !== '' ? requestId : randomUUID();
}

/**
 * Terminal error handler. Kept typed and parameter-complete (four arguments) so
 * Express recognises it as an error handler rather than a regular middleware.
 */
const errorHandler: ErrorRequestHandler = (
  err: unknown,
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  if (res.headersSent) {
    next(err);
    return;
  }

  const bodyParserError = mapBodyParserError(err);
  if (bodyParserError !== null) {
    res.status(bodyParserError.status).json(bodyParserError.body);
    return;
  }

  if (err instanceof TripFinishedError) {
    res.status(409).json(TRIP_FINISHED_BODY);
    return;
  }

  if (err instanceof TripAlreadyExistsError) {
    res.status(409).json(TRIP_ALREADY_EXISTS_BODY);
    return;
  }

  if (err instanceof TripNotFoundError) {
    res.status(404).json(TRIP_NOT_FOUND_BODY);
    return;
  }

  if (err instanceof ExpenseTripConflictError) {
    res.status(409).json(EXPENSE_TRIP_CONFLICT_BODY);
    return;
  }

  const route = resolveRoutePattern(req, res);
  logUnhandledRequestError({
    requestId: resolveRequestId(res),
    method: req.method,
    ...(route === undefined ? {} : { route }),
    status: 500,
    error: err,
  });
  res.status(500).json(INTERNAL_ERROR_BODY);
};

interface ReadinessPendingQuery extends PromiseLike<unknown> {
  signal?(signal: AbortSignal | null | undefined): unknown;
  cancel?(): Promise<void>;
}

interface ReadinessQueryClient {
  unsafe(query: string): ReadinessPendingQuery;
}

function isReadinessQueryClient(value: unknown): value is ReadinessQueryClient {
  return (
    (typeof value === 'object' || typeof value === 'function') &&
    value !== null &&
    typeof (value as { unsafe?: unknown }).unsafe === 'function'
  );
}

/** Resolves Drizzle's underlying postgres.js client so the probe query can be cancelled. */
function resolveReadinessClient(database: PostgresJsDatabase): ReadinessQueryClient | null {
  const candidate = database as unknown as {
    $client?: unknown;
    _?: { session?: { client?: unknown } };
  };
  if (isReadinessQueryClient(candidate.$client)) return candidate.$client;
  const sessionClient = candidate._?.session?.client;
  if (isReadinessQueryClient(sessionClient)) return sessionClient;
  return null;
}

async function executeReadinessQuery(
  database: PostgresJsDatabase,
  signal: AbortSignal,
): Promise<void> {
  const client = resolveReadinessClient(database);
  if (client !== null) {
    const query = client.unsafe('select 1');
    if (typeof query.signal === 'function') {
      query.signal(signal);
    } else if (typeof query.cancel === 'function') {
      const cancelQuery = query.cancel;
      const cancel = () => {
        void cancelQuery.call(query).catch(() => undefined);
      };
      if (signal.aborted) {
        cancel();
      } else {
        signal.addEventListener('abort', cancel, { once: true });
      }
      try {
        await query;
      } finally {
        signal.removeEventListener('abort', cancel);
      }
      return;
    }
    await query;
    return;
  }
  await database.execute(sql`select 1`);
}

function createReadinessTimeoutError(): Error {
  return Object.assign(new Error('Readiness probe timed out'), {
    name: 'TimeoutError',
    code: 'ETIMEDOUT',
  });
}

/** Runs `select 1` with a bounded timeout and cancels it; failures report not ready. */
async function checkDatabaseReady(
  database: PostgresJsDatabase,
  timeoutMs: number,
): Promise<boolean> {
  const controller = new AbortController();
  let timedOut = false;
  let timer: NodeJS.Timeout | undefined;

  const queryResult = executeReadinessQuery(database, controller.signal).then(
    () => true,
    (error: unknown) => {
      if (!timedOut) {
        logReadinessFailure({ error });
      }
      return false;
    },
  );

  const timeout = new Promise<boolean>((resolve) => {
    timer = setTimeout(() => {
      timedOut = true;
      logReadinessFailure({ error: createReadinessTimeoutError() });
      controller.abort();
      resolve(false);
    }, timeoutMs);
    timer.unref?.();
  });

  try {
    return await Promise.race([queryResult, timeout]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

export interface CreateAppOptions {
  mailer?: Mailer | undefined;
  env?: NodeJS.ProcessEnv | undefined;
}

/** Builds the configured Express application without opening a socket. */
export function createApp(
  database: PostgresJsDatabase,
  options: CreateAppOptions = {},
): Express {
  const app = express();
  const env = options.env ?? process.env;
  const readinessTimeoutMs = resolveReadinessTimeoutMs(env.READINESS_TIMEOUT_MS);
  const authEnv = parseAuthEnv(env);
  const mailer = options.mailer ?? createMailer(authEnv.SMTP);
  const auth = createAuth(database, authEnv, { mailer, nodeEnv: env.NODE_ENV });
  const requireSession = createRequireAuth(auth);

  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    const requestId = randomUUID();
    res.locals.requestId = requestId;
    res.setHeader('X-Request-Id', requestId);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  for (const mountPath of ['/expenses', '/trips', '/admin/users'] as const) {
    app.use(mountPath, (_req, res, next) => {
      res.locals.routeBase = mountPath;
      next();
    });
    app.use(mountPath, requireSession);
  }
  app.use('/admin/users', createRequireAdmin());

  app.use(express.json({ limit: '100kb' }));

  app.get('/health', (_req, res) => {
    res.status(200).json(HEALTH_BODY);
  });

  app.get('/ready', async (_req, res) => {
    const ready = await checkDatabaseReady(database, readinessTimeoutMs);
    if (ready) {
      res.status(200).json(READY_BODY);
      return;
    }
    res.status(503).json(NOT_READY_BODY);
  });

  app.use('/auth', ...createAuthMiddleware(auth, mailer, database));

  app.use('/expenses', createExpenseRouter(database));
  app.use('/trips', createTripExpenseRouter(database));
  app.use('/trips', createTripRouter(database));
  app.use('/admin/users', createAdminUsersRouter(auth, mailer, database));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
