import express, {
  type ErrorRequestHandler,
  type Express,
  type NextFunction,
  type Request,
  type RequestHandler,
  type Response,
} from 'express';

/**
 * Body of `GET /health`.
 *
 * Exported so clients and future tests can assert on the exact shape instead of
 * duplicating it.
 */
export interface HealthResponse {
  status: 'ok';
}

/** Body of every error response, including the 404 fallback. */
export interface ErrorResponse {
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

  console.error('[api] unhandled request error:', err);
  res.status(500).json(INTERNAL_ERROR_BODY);
};

/**
 * Builds the configured Express application without opening a socket, so tests
 * can exercise routes in-process later.
 */
export function createApp(): Express {
  const app = express();

  app.disable('x-powered-by');

  app.get('/health', (_req, res) => {
    res.status(200).json(HEALTH_BODY);
  });

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

/** Singleton instance consumed by `src/server.ts`. */
export const app: Express = createApp();

export default app;
