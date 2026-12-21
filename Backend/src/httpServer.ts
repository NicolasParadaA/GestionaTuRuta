import type { Server } from 'node:http'
import type { Express } from 'express'

/** Minimal database client surface needed to close connections on shutdown. */
export interface DatabaseCloser {
  end(options?: { timeout?: number }): Promise<unknown>
}

export interface ServerLogger {
  info(message: string): void
  error(message: string): void
}

export interface GracefulShutdownOptions {
  server: Server
  databaseClient: DatabaseCloser
  drainMs: number
  logger: ServerLogger
  exit: (code: number) => void
}

export interface GracefulShutdown {
  shutdown(signal: string): Promise<void>
}

type ShutdownPhase = 'running' | 'draining' | 'complete' | 'forced'

function readErrorCode(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null) return undefined
  const code = (error as { code?: unknown }).code
  return typeof code === 'string' ? code : undefined
}

/**
 * Wraps HTTP server shutdown: stop accepting, wait for in-flight requests up to
 * `drainMs`, then force-close connections and close the database client. A
 * second signal forces an immediate non-zero exit.
 */
export function createGracefulShutdown(options: GracefulShutdownOptions): GracefulShutdown {
  const { server, databaseClient, drainMs, logger, exit } = options
  let phase: ShutdownPhase = 'running'
  let shutdownPromise: Promise<void> | undefined
  const isForced = (): boolean => phase === 'forced'

  const forceShutdown = (signal: string): void => {
    if (phase === 'forced' || phase === 'complete') return
    phase = 'forced'
    logger.error(`[api] received ${signal} during shutdown; forcing exit`)
    server.closeAllConnections()
    exit(1)
  }

  const performShutdown = async (signal: string): Promise<void> => {
    logger.info(`[api] received ${signal}; shutting down`)
    let exitCode = 0

    const serverClosed = new Promise<void>((resolve) => {
      server.close((error) => {
        if (error !== undefined && readErrorCode(error) !== 'ERR_SERVER_NOT_RUNNING') {
          const code = readErrorCode(error)
          logger.error(`[api] HTTP server closed with error${code === undefined ? '' : ` (${code})`}`)
          exitCode = 1
        }
        resolve()
      })
    })

    const drainTimer = setTimeout(() => {
      logger.error(`[api] shutdown drain timed out after ${drainMs}ms; closing connections`)
      server.closeIdleConnections()
      server.closeAllConnections()
    }, drainMs)
    drainTimer.unref?.()

    try {
      await serverClosed
    } finally {
      clearTimeout(drainTimer)
    }

    if (isForced()) return

    try {
      await databaseClient.end({ timeout: 5 })
    } catch {
      logger.error('[api] database client failed to close cleanly')
      exitCode = 1
    }

    if (isForced()) return
    phase = 'complete'
    exit(exitCode)
  }

  return {
    shutdown(signal: string): Promise<void> {
      if (phase === 'running') {
        phase = 'draining'
        shutdownPromise = performShutdown(signal)
        return shutdownPromise
      }
      if (phase === 'draining') {
        forceShutdown(signal)
      }
      return shutdownPromise ?? Promise.resolve()
    },
  }
}

export interface StartHttpServerOptions {
  app: Express
  databaseClient: DatabaseCloser
  port: number
  host: string
  shutdownDrainMs: number
  logger?: ServerLogger
  exit?: (code: number) => void
  setExitCode?: (code: number) => void
  installSignalHandlers?: boolean
}

export interface HttpServerHandle {
  readonly server: Server
  readonly port: number
  shutdown(signal?: string): Promise<void>
}

async function closeDatabaseQuietly(
  databaseClient: DatabaseCloser,
  logger: ServerLogger,
): Promise<void> {
  try {
    await databaseClient.end({ timeout: 5 })
  } catch {
    logger.error('[api] database client failed to close cleanly')
  }
}

/**
 * Starts the HTTP server on the configured host/port. Listen errors are handled
 * without unhandled exceptions: they log concisely, close the database client and
 * set a non-zero exit code. Signal handlers drain in-flight requests before
 * closing the database.
 */
export async function startHttpServer(
  options: StartHttpServerOptions,
): Promise<HttpServerHandle | null> {
  const logger = options.logger ?? console
  const setExitCode =
    options.setExitCode ??
    ((code: number) => {
      process.exitCode = code
    })

  const server = options.app.listen(options.port, options.host)

  const listening = await new Promise<boolean>((resolve) => {
    const onError = (error: unknown) => {
      server.removeListener('listening', onListening)
      const code = readErrorCode(error)
      if (code === 'EADDRINUSE') {
        logger.error(`[api] port ${options.port} is already in use on ${options.host}`)
      } else {
        logger.error(
          `[api] failed to listen on ${options.host}:${options.port}${code === undefined ? '' : ` (${code})`}`,
        )
      }
      void closeDatabaseQuietly(options.databaseClient, logger).finally(() => {
        setExitCode(1)
        resolve(false)
      })
    }
    const onListening = () => {
      server.removeListener('error', onError)
      resolve(true)
    }

    server.once('error', onError)
    server.once('listening', onListening)
  })

  if (!listening) return null

  const address = server.address()
  if (address === null || typeof address === 'string') {
    logger.error('[api] server did not bind to a TCP port')
    server.close()
    await closeDatabaseQuietly(options.databaseClient, logger)
    setExitCode(1)
    return null
  }

  server.on('error', (error: unknown) => {
    const code = readErrorCode(error)
    logger.error(`[api] HTTP server error${code === undefined ? '' : ` (${code})`}`)
  })

  const signalHandlers = new Map<NodeJS.Signals, () => void>()
  const cleanupSignalHandlers = (): void => {
    for (const [signal, handler] of signalHandlers) {
      process.off(signal, handler)
    }
    signalHandlers.clear()
  }
  const exit =
    options.exit ??
    ((code: number) => {
      cleanupSignalHandlers()
      process.exit(code)
    })
  const graceful = createGracefulShutdown({
    server,
    databaseClient: options.databaseClient,
    drainMs: options.shutdownDrainMs,
    logger,
    exit: (code) => {
      cleanupSignalHandlers()
      exit(code)
    },
  })

  if (options.installSignalHandlers !== false) {
    for (const signal of ['SIGTERM', 'SIGINT'] as const) {
      const handler = () => {
        void graceful.shutdown(signal)
      }
      signalHandlers.set(signal, handler)
      process.on(signal, handler)
    }
  }

  logger.info(`[api] listening on http://${options.host}:${address.port}`)

  return {
    server,
    port: address.port,
    shutdown: (signal = 'shutdown') => graceful.shutdown(signal),
  }
}
