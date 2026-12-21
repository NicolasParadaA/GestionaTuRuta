import express, {
  type ErrorRequestHandler,
  type Express,
  type NextFunction,
  type Request,
  type RequestHandler,
  type Response,
} from 'express';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { ExpenseTripConflictError, TripFinishedError } from './features/fletes/domainErrors.js';
import { createExpenseRouter, createTripExpenseRouter } from './features/fletes/expenseRoutes.js';
import { createTripRouter } from './features/fletes/tripRoutes.js';

/** Body of `GET /health`. */
interface HealthResponse {
  status: 'ok';
}

/** Body of every error response, including the 404 fallback. */
interface ErrorResponse {
  error: {
    message: string;
  };
}

const HEALTH_BODY: HealthResponse = { status: 'ok' };

const NOT_FOUND_BODY: ErrorResponse = {
  error: { message: 'Not Found' },
};

const INTERNAL_ERROR_BODY: ErrorResponse = {
  error: { message: 'Internal Server Error' },
};

const INVALID_JSON_BODY: ErrorResponse = {
  error: { message: 'Invalid JSON' },
};

const TRIP_FINISHED_BODY: ErrorResponse = {
  error: { message: 'Trip is finished' },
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

/**
 * Terminal 404 handler: anything that reaches the end of the stack gets a JSON
 * body instead of Express' HTML default.
 */
const notFoundHandler: RequestHandler = (_req, res) => {
  res.status(404).json(NOT_FOUND_BODY);
};

/**
 * Terminal error handler. Kept typed and parameter-complete (four arguments) so
 * Express recognises it as an error handler rather than a regular middleware.
 */
const errorHandler: ErrorRequestHandler = (
  err: unknown,
  _req: Request,
  res: Response,
  next: NextFunction,
) => {
  if (res.headersSent) {
    next(err);
    return;
  }

  if (isMalformedJsonError(err)) {
    res.status(400).json(INVALID_JSON_BODY);
    return;
  }

  if (err instanceof TripFinishedError) {
    res.status(409).json(TRIP_FINISHED_BODY);
    return;
  }

  if (err instanceof ExpenseTripConflictError) {
    res.status(409).json(EXPENSE_TRIP_CONFLICT_BODY);
    return;
  }

  console.error('[api] unhandled request error:', err);
  res.status(500).json(INTERNAL_ERROR_BODY);
};

/** Builds the configured Express application without opening a socket. */
export function createApp(database: PostgresJsDatabase): Express {
  const app = express();

  app.disable('x-powered-by');
  app.use(express.json());

  app.get('/health', (_req, res) => {
    res.status(200).json(HEALTH_BODY);
  });

  app.use('/expenses', createExpenseRouter(database));
  app.use('/trips', createTripExpenseRouter(database));
  app.use('/trips', createTripRouter(database));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
