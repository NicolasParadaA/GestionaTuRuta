import { RequestError } from '../api/errors'
import type { ConnectionMonitor } from './connection'
import type { OutboxStore } from './outbox'
import type {
  OfflineConflict,
  OperationBase,
  OutboxOperation,
  OutboxOperationKind,
} from './types'

export type SyncTransportRequest = {
  operation: OutboxOperation
  /** Clave de idempotencia estable: el opId se reutiliza en cada reintento. */
  idempotencyKey: string
  attempt: number
}

export type SyncTransportResponse = {
  status: number
  body?: unknown
  serverState?: unknown
  serverVersion?: string | number | null
  serverSnapshotHash?: string | null
  retryAfterMs?: number
  message?: string
}

export type SyncExecutor = (
  request: SyncTransportRequest,
) => Promise<SyncTransportResponse>

export type SyncTransport = SyncExecutor

export type SyncCurrentSnapshot = {
  state?: unknown
  version?: string | number | null
  snapshotHash?: string | null
}

export type SyncFetchCurrent = (
  operation: OutboxOperation,
  context: { accountId: string },
) => Promise<SyncCurrentSnapshot | null>

export type SyncTriggerEnvironment = {
  onOnline?: (listener: () => void) => () => void
  onVisibilityVisible?: (listener: () => void) => () => void
  onFocus?: (listener: () => void) => () => void
}

export type OperationSuccessUpdate = {
  accountId: string
  operation: OutboxOperation
  result: unknown
  response: SyncTransportResponse
  serverState: unknown
  serverVersion: string | number | null
  serverSnapshotHash: string | null
}

export type ServerSnapshotUpdate = {
  accountId: string
  operation: OutboxOperation | null
  reason: 'conflict-discard' | 'conflict-reload'
  serverState: unknown
  serverVersion: string | number | null
  serverSnapshotHash: string | null
}

export type ConflictResolution =
  | { action: 'retry'; refreshedBase?: Partial<OperationBase> }
  | { action: 'discard-local' }
  | { action: 'reload-server'; keepLocal?: boolean }

export type SyncSkipReason =
  | 'offline'
  | 'backoff'
  | 'conflict'
  | 'rejected'
  | 'unauthorized'

export type SyncRunSummary = {
  accountId: string | null
  succeeded: number
  conflicts: number
  retries: number
  unauthorized: boolean
  paused: boolean
  empty: boolean
  skipReason: SyncSkipReason | null
}

export type SyncRunOptions = {
  manual?: boolean
}

export type SyncRunnerOptions = {
  accountId: string | (() => string | null)
  outbox: OutboxStore
  connection?: ConnectionMonitor
  transport?: SyncTransport
  executors?: Partial<Record<OutboxOperationKind, SyncExecutor>>
  fetchCurrent?: SyncFetchCurrent
  onOperationSuccess?: (update: OperationSuccessUpdate) => void | Promise<void>
  onServerSnapshot?: (update: ServerSnapshotUpdate) => void | Promise<void>
  onAuthExpired?: (context: {
    accountId: string
    operation: OutboxOperation
  }) => void | Promise<void>
  onConflict?: (conflict: OfflineConflict) => void
  now?: () => number
  backoffMs?: (retries: number) => number
  environment?: SyncTriggerEnvironment
}

export function createBrowserSyncTriggerEnvironment(): SyncTriggerEnvironment {
  return {
    onOnline: (listener) => {
      if (typeof window === 'undefined') return () => {}
      window.addEventListener('online', listener)
      return () => window.removeEventListener('online', listener)
    },
    onVisibilityVisible: (listener) => {
      if (typeof document === 'undefined') return () => {}
      const handler = (): void => {
        if (document.visibilityState === 'visible') listener()
      }
      document.addEventListener('visibilitychange', handler)
      return () => document.removeEventListener('visibilitychange', handler)
    },
    onFocus: (listener) => {
      if (typeof window === 'undefined') return () => {}
      window.addEventListener('focus', listener)
      return () => window.removeEventListener('focus', listener)
    },
  }
}

function canonicalize(value: unknown): unknown {
  if (value === null || typeof value !== 'object') {
    if (typeof value === 'number' && !Number.isFinite(value)) return String(value)
    if (typeof value === 'bigint') return value.toString()
    return value
  }
  if (Array.isArray(value)) return value.map((item) => canonicalize(item))
  const record = value as Record<string, unknown>
  const sorted: Record<string, unknown> = {}
  for (const key of Object.keys(record).sort()) {
    sorted[key] = canonicalize(record[key])
  }
  return sorted
}

/** Huella determinista y síncrona de un snapshot para detectar bases divergentes. */
export function snapshotHashOf(value: unknown): string {
  const text = JSON.stringify(canonicalize(value)) ?? 'undefined'
  let hash = 0x811c9dc5
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}

export function defaultBackoffMs(retries: number): number {
  return Math.min(30_000, 1_000 * 2 ** Math.max(0, retries - 1))
}

function bodyField(body: unknown, key: string): unknown {
  if (typeof body !== 'object' || body === null) return undefined
  return (body as Record<string, unknown>)[key]
}

function asVersion(value: unknown): string | number | null {
  if (typeof value === 'string' || typeof value === 'number') return value
  return null
}

function asString(value: unknown): string | null {
  return typeof value === 'string' ? value : null
}

function errorMessageOf(error: unknown): string {
  if (error instanceof Error && error.message !== '') return error.message
  if (typeof error === 'string' && error !== '') return error
  return 'Error de red'
}

export class SyncRunner {
  private readonly resolveAccount: () => string | null
  private readonly outbox: OutboxStore
  private readonly connection: ConnectionMonitor | undefined
  private readonly transport: SyncTransport | undefined
  private readonly executors: Partial<Record<OutboxOperationKind, SyncExecutor>>
  private readonly fetchCurrent: SyncFetchCurrent | undefined
  private readonly onOperationSuccess:
    | ((update: OperationSuccessUpdate) => void | Promise<void>)
    | undefined
  private readonly onServerSnapshot:
    | ((update: ServerSnapshotUpdate) => void | Promise<void>)
    | undefined
  private readonly onAuthExpired:
    | ((context: { accountId: string; operation: OutboxOperation }) => void | Promise<void>)
    | undefined
  private readonly onConflict: ((conflict: OfflineConflict) => void) | undefined
  private readonly now: () => number
  private readonly backoffMs: (retries: number) => number
  private readonly environment: SyncTriggerEnvironment | undefined
  private readonly detachTriggers: Array<() => void> = []
  private unsubscribeManualRetry: (() => void) | null = null
  private unsubscribeOutbox: (() => void) | null = null
  private started = false
  private activeRun: Promise<SyncRunSummary> | null = null
  private rerunRequested = false
  private pendingManual = false

  constructor(options: SyncRunnerOptions) {
    this.resolveAccount =
      typeof options.accountId === 'function'
        ? options.accountId
        : () => options.accountId as string
    this.outbox = options.outbox
    this.connection = options.connection
    this.transport = options.transport
    this.executors = options.executors ?? {}
    this.fetchCurrent = options.fetchCurrent
    this.onOperationSuccess = options.onOperationSuccess
    this.onServerSnapshot = options.onServerSnapshot
    this.onAuthExpired = options.onAuthExpired
    this.onConflict = options.onConflict
    this.now = options.now ?? (() => Date.now())
    this.backoffMs = options.backoffMs ?? defaultBackoffMs
    this.environment = options.environment
  }

  private accountId(): string | null {
    const value = this.resolveAccount()
    if (typeof value !== 'string' || value.trim() === '') return null
    return value
  }

  private emptySummary(accountId: string | null): SyncRunSummary {
    return {
      accountId,
      succeeded: 0,
      conflicts: 0,
      retries: 0,
      unauthorized: false,
      paused: false,
      empty: false,
      skipReason: null,
    }
  }

  async refreshPendingCount(): Promise<number> {
    const accountId = this.accountId()
    if (accountId === null) return 0
    try {
      const pending = await this.outbox.countPending(accountId)
      this.connection?.setPendingCount(pending)
      return pending
    } catch {
      return 0
    }
  }

  /**
   * Dispara la sincronización en segundo plano respetando el single-flight. Las llamadas
   * automáticas concurrentes marcan un reprocesamiento al terminar la ejecución activa.
   */
  private triggerRun(options: SyncRunOptions = {}): void {
    if (this.activeRun !== null) {
      this.rerunRequested = true
      if (options.manual === true) this.pendingManual = true
      return
    }
    void this.run(options).catch(() => undefined)
  }

  async start(): Promise<SyncRunSummary> {
    if (!this.started) {
      this.started = true
      this.connection?.start()
      const environment = this.environment ?? createBrowserSyncTriggerEnvironment()
      if (environment.onOnline !== undefined) {
        this.detachTriggers.push(
          environment.onOnline(() => {
            this.connection?.reportBrowserOnline(true)
            this.triggerRun({ manual: true })
          }),
        )
      }
      if (environment.onVisibilityVisible !== undefined) {
        this.detachTriggers.push(
          environment.onVisibilityVisible(() => {
            this.triggerRun()
          }),
        )
      }
      if (environment.onFocus !== undefined) {
        this.detachTriggers.push(
          environment.onFocus(() => {
            this.triggerRun()
          }),
        )
      }
      if (this.connection !== undefined) {
        this.unsubscribeManualRetry = this.connection.onManualRetry(() => {
          this.triggerRun({ manual: true })
        })
      }
      this.unsubscribeOutbox = this.outbox.subscribe((accountId) => {
        if (accountId === this.accountId()) void this.refreshPendingCount()
      })
    }
    await this.refreshPendingCount()
    return this.run()
  }

  stop(): void {
    if (!this.started) return
    this.started = false
    for (const detach of this.detachTriggers.splice(0)) detach()
    this.unsubscribeManualRetry?.()
    this.unsubscribeManualRetry = null
    this.unsubscribeOutbox?.()
    this.unsubscribeOutbox = null
  }

  run(options: SyncRunOptions = {}): Promise<SyncRunSummary> {
    if (this.activeRun !== null) return this.activeRun
    const runPromise = this.executeRun(options).finally(() => {
      this.activeRun = null
      if (this.rerunRequested) {
        const manual = this.pendingManual
        this.rerunRequested = false
        this.pendingManual = false
        this.triggerRun({ manual })
      }
    })
    this.activeRun = runPromise
    return runPromise
  }

  private isBackoffActive(operation: OutboxOperation): boolean {
    if (operation.nextAttemptAt === null) return false
    const next = Date.parse(operation.nextAttemptAt)
    if (Number.isNaN(next)) return false
    return next > this.now()
  }

  private isAlreadyApplied(
    operation: OutboxOperation,
    current: SyncCurrentSnapshot | null,
  ): boolean {
    if (operation.expectedAfterHash === null || operation.expectedAfterHash === undefined) {
      return false
    }
    if (current === null) return false
    const currentHash =
      current.snapshotHash ??
      ('state' in current && current.state !== undefined
        ? snapshotHashOf(current.state)
        : null)
    return currentHash !== null && currentHash === operation.expectedAfterHash
  }

  private detectConflict(
    operation: OutboxOperation,
    current: SyncCurrentSnapshot | null,
  ): boolean {
    const hasRecordedBase =
      operation.baseVersion !== null ||
      operation.baseSnapshotHash !== null ||
      operation.baseState !== null
    if (current === null) return hasRecordedBase

    if (
      operation.baseVersion !== null &&
      current.version !== null &&
      current.version !== undefined &&
      String(operation.baseVersion) !== String(current.version)
    ) {
      return true
    }

    if (operation.baseSnapshotHash !== null) {
      const currentHash =
        current.snapshotHash ??
        ('state' in current && current.state !== undefined
          ? snapshotHashOf(current.state)
          : null)
      if (currentHash !== null && operation.baseSnapshotHash !== currentHash) {
        return true
      }
    }

    const hasVersionOrHashBase =
      operation.baseVersion !== null || operation.baseSnapshotHash !== null
    if (
      !hasVersionOrHashBase &&
      operation.baseState !== null &&
      'state' in current &&
      current.state !== undefined &&
      snapshotHashOf(operation.baseState) !== snapshotHashOf(current.state)
    ) {
      return true
    }

    return false
  }

  private async safeAuthExpired(
    accountId: string,
    operation: OutboxOperation,
  ): Promise<void> {
    try {
      await this.onAuthExpired?.({ accountId, operation })
    } catch {
      // La sesión vencida no debe borrar ni alterar la cola pendiente.
    }
  }

  private async recordConflict(
    accountId: string,
    operation: OutboxOperation,
    info: {
      reason: 'base-mismatch' | 'http-409' | 'server-conflict'
      serverState: unknown
      serverVersion: string | number | null
      serverSnapshotHash: string | null
      message: string
    },
    summary: SyncRunSummary,
  ): Promise<void> {
    const conflict = await this.outbox.moveToConflict(accountId, operation.opId, {
      reason: info.reason,
      serverState: info.serverState,
      serverVersion: info.serverVersion,
      serverSnapshotHash: info.serverSnapshotHash,
      message: info.message,
      detectedAt: new Date(this.now()).toISOString(),
    })
    this.connection?.setLastSyncError(info.message)
    summary.conflicts += 1
    summary.paused = true
    summary.skipReason = 'conflict'
    try {
      this.onConflict?.(conflict)
    } catch {
      // La notificación de conflicto no debe perder el conflicto ya persistido.
    }
  }

  private async handleUnauthorized(
    accountId: string,
    operation: OutboxOperation,
    summary: SyncRunSummary,
  ): Promise<'pause'> {
    this.connection?.reportResponse({ status: 401 })
    this.connection?.setLastSyncError('Tu sesión expiró. Inicia sesión nuevamente.')
    summary.unauthorized = true
    summary.paused = true
    summary.skipReason = 'unauthorized'
    await this.safeAuthExpired(accountId, operation)
    return 'pause'
  }

  private async handleTransientFailure(
    accountId: string,
    operation: OutboxOperation,
    message: string,
    retryAfterMs: number | undefined,
    summary: SyncRunSummary,
  ): Promise<'pause'> {
    const retries = operation.retries + 1
    const delay =
      retryAfterMs !== undefined
        ? Math.max(0, retryAfterMs)
        : Math.max(0, this.backoffMs(retries))
    const now = this.now()
    await this.outbox.update(accountId, operation.opId, {
      retries,
      status: 'pending',
      lastAttemptAt: new Date(now).toISOString(),
      nextAttemptAt: new Date(now + delay).toISOString(),
      lastError: message,
    })
    this.connection?.setLastSyncError(message)
    summary.retries += 1
    summary.paused = true
    summary.skipReason = 'backoff'
    return 'pause'
  }

  private async handleRejectedResponse(
    accountId: string,
    operation: OutboxOperation,
    status: number,
    message: string,
    summary: SyncRunSummary,
  ): Promise<'pause'> {
    this.connection?.reportResponse({ status })
    await this.outbox.update(accountId, operation.opId, {
      status: 'failed',
      retries: operation.retries + 1,
      lastAttemptAt: new Date(this.now()).toISOString(),
      lastError: message,
      nextAttemptAt: null,
    })
    this.connection?.setLastSyncError(message)
    summary.paused = true
    summary.skipReason = 'rejected'
    return 'pause'
  }

  private async handleThrownFailure(
    accountId: string,
    operation: OutboxOperation,
    error: unknown,
    summary: SyncRunSummary,
  ): Promise<'pause'> {
    if (error instanceof RequestError && error.kind === 'http') {
      if (error.status === 401) {
        return this.handleUnauthorized(accountId, operation, summary)
      }
      if (error.status === 409) {
        return this.handleConflictResponse(
          accountId,
          operation,
          { status: 409, message: error.message },
          summary,
        )
      }
      if (error.status !== undefined && error.status >= 500) {
        this.connection?.reportResponse({ status: error.status })
        return this.handleTransientFailure(
          accountId,
          operation,
          error.message,
          undefined,
          summary,
        )
      }
      if (
        error.status === 408 ||
        error.status === 425 ||
        error.status === 429
      ) {
        if (error.status === 408) {
          this.connection?.reportResponse({ status: 408 })
        } else {
          this.connection?.reportResponse({ status: error.status })
        }
        return this.handleTransientFailure(
          accountId,
          operation,
          error.message,
          undefined,
          summary,
        )
      }
      return this.handleRejectedResponse(
        accountId,
        operation,
        error.status ?? 400,
        error.message,
        summary,
      )
    }
    this.connection?.reportFailure(error)
    return this.handleTransientFailure(
      accountId,
      operation,
      errorMessageOf(error),
      undefined,
      summary,
    )
  }

  private async handleConflictResponse(
    accountId: string,
    operation: OutboxOperation,
    response: SyncTransportResponse,
    summary: SyncRunSummary,
  ): Promise<'pause'> {
    let current: SyncCurrentSnapshot | null = null
    if (this.fetchCurrent !== undefined) {
      try {
        current = await this.fetchCurrent(operation, { accountId })
      } catch {
        current = null
      }
    }
    this.connection?.reportResponse({ status: 409 })
    const serverVersion =
      current !== null && 'version' in current
        ? current.version ?? null
        : response.serverVersion ??
          asVersion(bodyField(response.body, 'version'))
    const serverSnapshotHash =
      current !== null && 'snapshotHash' in current
        ? current.snapshotHash ?? null
        : response.serverSnapshotHash ??
          asString(bodyField(response.body, 'snapshotHash'))
    const serverState =
      current !== null && 'state' in current
        ? current.state
        : response.serverState ??
          bodyField(response.body, 'state') ??
          bodyField(response.body, 'snapshot') ??
          response.body ??
          null
    const message =
      response.message ??
      'Los datos cambiaron en el servidor. Elige cómo continuar.'
    await this.recordConflict(
      accountId,
      operation,
      {
        reason: 'http-409',
        serverState,
        serverVersion,
        serverSnapshotHash,
        message,
      },
      summary,
    )
    return 'pause'
  }

  private async recordSuccess(
    accountId: string,
    operation: OutboxOperation,
    update: OperationSuccessUpdate,
    summary: SyncRunSummary,
  ): Promise<'continue' | 'pause'> {
    try {
      await this.onOperationSuccess?.(update)
    } catch (error) {
      const message = errorMessageOf(error)
      const retries = operation.retries + 1
      const now = this.now()
      await this.outbox.update(accountId, operation.opId, {
        retries,
        status: 'pending',
        lastAttemptAt: new Date(now).toISOString(),
        nextAttemptAt: new Date(
          now + Math.max(0, this.backoffMs(retries)),
        ).toISOString(),
        lastError: message,
      })
      this.connection?.setLastSyncError(message)
      summary.retries += 1
      summary.paused = true
      summary.skipReason = 'backoff'
      return 'pause'
    }
    // Idempotente: si el opId ya no está (por una carrera o reintento), remove devuelve null.
    await this.outbox.remove(accountId, operation.opId)
    this.connection?.reportSuccess()
    this.connection?.setLastSyncError(null)
    summary.succeeded += 1
    return 'continue'
  }

  private async attemptOperation(
    accountId: string,
    operation: OutboxOperation,
    summary: SyncRunSummary,
  ): Promise<'continue' | 'pause'> {
    if (this.fetchCurrent !== undefined) {
      let current: SyncCurrentSnapshot | null
      try {
        current = await this.fetchCurrent(operation, { accountId })
      } catch (error) {
        return this.handleThrownFailure(accountId, operation, error, summary)
      }
      if (this.isAlreadyApplied(operation, current)) {
        const serverState =
          current !== null && 'state' in current ? current.state : null
        const serverVersion =
          current !== null && 'version' in current ? current.version ?? null : null
        const serverSnapshotHash =
          current !== null
            ? current.snapshotHash ??
              ('state' in current && current.state !== undefined
                ? snapshotHashOf(current.state)
                : null)
            : null
        this.connection?.reportSuccess()
        const update: OperationSuccessUpdate = {
          accountId,
          operation,
          result: serverState,
          response: { status: 200, body: serverState, serverState },
          serverState,
          serverVersion,
          serverSnapshotHash,
        }
        return this.recordSuccess(accountId, operation, update, summary)
      }
      if (this.detectConflict(operation, current)) {
        this.connection?.reportResponse({ status: 200 })
        await this.recordConflict(
          accountId,
          operation,
          {
            reason: 'base-mismatch',
            serverState:
              current !== null && 'state' in current ? current.state : null,
            serverVersion:
              current !== null && 'version' in current
                ? current.version ?? null
                : null,
            serverSnapshotHash:
              current !== null && 'snapshotHash' in current
                ? current.snapshotHash ?? null
                : null,
            message: 'Los datos cambiaron en el servidor.',
          },
          summary,
        )
        return 'pause'
      }
    }

    const executor = this.executors[operation.kind] ?? this.transport
    if (executor === undefined) {
      const message = `No hay transporte configurado para ${operation.kind}`
      this.connection?.setLastSyncError(message)
      return this.handleTransientFailure(
        accountId,
        operation,
        message,
        undefined,
        summary,
      )
    }

    let response: SyncTransportResponse
    try {
      response = await executor({
        operation,
        idempotencyKey: operation.opId,
        attempt: operation.retries + 1,
      })
    } catch (error) {
      return this.handleThrownFailure(accountId, operation, error, summary)
    }

    if (response.status >= 200 && response.status < 300) {
      const serverVersion =
        response.serverVersion ??
        asVersion(bodyField(response.body, 'version'))
      const serverSnapshotHash =
        response.serverSnapshotHash ??
        asString(bodyField(response.body, 'snapshotHash'))
      const serverState =
        response.serverState ??
        bodyField(response.body, 'state') ??
        bodyField(response.body, 'snapshot') ??
        undefined
      const update: OperationSuccessUpdate = {
        accountId,
        operation,
        result: response.body,
        response,
        serverState,
        serverVersion,
        serverSnapshotHash,
      }
      return this.recordSuccess(accountId, operation, update, summary)
    }

    if (response.status === 401) {
      return this.handleUnauthorized(accountId, operation, summary)
    }
    if (response.status === 409) {
      return this.handleConflictResponse(
        accountId,
        operation,
        response,
        summary,
      )
    }
    if (
      response.status === 408 ||
      response.status === 425 ||
      response.status === 429 ||
      response.status >= 500
    ) {
      this.connection?.reportResponse({ status: response.status })
      return this.handleTransientFailure(
        accountId,
        operation,
        response.message ?? `HTTP ${response.status}`,
        response.retryAfterMs,
        summary,
      )
    }
    return this.handleRejectedResponse(
      accountId,
      operation,
      response.status,
      response.message ?? `HTTP ${response.status}`,
      summary,
    )
  }

  private async executeRun(options: SyncRunOptions): Promise<SyncRunSummary> {
    const accountId = this.accountId()
    const summary = this.emptySummary(accountId)
    if (accountId === null) {
      summary.empty = true
      return summary
    }
    this.connection?.setSyncing(true)
    try {
      const initialQueue = await this.outbox.list(accountId)
      this.connection?.setPendingCount(initialQueue.length)
      if (initialQueue.length === 0) {
        summary.empty = true
        return summary
      }
      const conflicts = await this.outbox.listConflicts(accountId)
      if (conflicts.length > 0) {
        summary.paused = true
        summary.skipReason = 'conflict'
        return summary
      }
      if (this.connection?.getSnapshot().status === 'offline') {
        summary.paused = true
        summary.skipReason = 'offline'
        return summary
      }

      while (true) {
        const queue = await this.outbox.list(accountId)
        this.connection?.setPendingCount(queue.length)
        if (queue.length === 0) break
        if ((await this.outbox.listConflicts(accountId)).length > 0) {
          summary.paused = true
          summary.skipReason = 'conflict'
          break
        }
        const operation = queue[0]
        if (operation === undefined) break
        if (options.manual !== true) {
          if (operation.status === 'failed') {
            summary.paused = true
            summary.skipReason = 'rejected'
            break
          }
          if (this.isBackoffActive(operation)) {
            summary.paused = true
            summary.skipReason = 'backoff'
            break
          }
        }
        if (this.connection?.getSnapshot().status === 'offline') {
          summary.paused = true
          summary.skipReason = 'offline'
          break
        }
        const outcome = await this.attemptOperation(accountId, operation, summary)
        if (outcome === 'pause') break
      }
      return summary
    } finally {
      await this.refreshPendingCount()
      this.connection?.setSyncing(false)
    }
  }

  private async applyServerSnapshot(update: ServerSnapshotUpdate): Promise<void> {
    try {
      await this.onServerSnapshot?.(update)
    } catch {
      // El snapshot del servidor queda como fuente de verdad; el conflicto no se pierde si
      // el consumidor falla porque la resolución se completa después de aplicar el estado.
    }
  }

  async resolveConflict(
    conflictId: string,
    resolution: ConflictResolution,
  ): Promise<SyncRunSummary> {
    const accountId = this.accountId()
    if (accountId === null) {
      throw new Error('No hay cuenta activa para resolver el conflicto')
    }
    const conflict = await this.outbox.getConflict(accountId, conflictId)
    if (conflict === null) {
      throw new Error(`Conflicto no encontrado: ${conflictId}`)
    }

    if (resolution.action === 'retry') {
      let base: Partial<OperationBase>
      if (resolution.refreshedBase !== undefined) {
        base = { ...resolution.refreshedBase }
      } else if (this.fetchCurrent !== undefined) {
        let current: SyncCurrentSnapshot | null
        try {
          current = await this.fetchCurrent(conflict.operation, { accountId })
        } catch (error) {
          this.connection?.reportFailure(error)
          this.connection?.setLastSyncError(errorMessageOf(error))
          throw error
        }
        base = {
          baseVersion: current !== null && 'version' in current ? current.version ?? null : null,
          baseSnapshotHash:
            current !== null && 'snapshotHash' in current
              ? current.snapshotHash ?? null
              : null,
          baseState:
            current !== null && 'state' in current ? current.state : null,
        }
      } else {
        base = {}
      }
      await this.outbox.requeueConflict(accountId, conflictId, base)
      return this.run({ manual: true })
    }

    if (resolution.action === 'discard-local') {
      await this.applyServerSnapshot({
        accountId,
        operation: conflict.operation,
        reason: 'conflict-discard',
        serverState: conflict.serverState,
        serverVersion: conflict.serverVersion,
        serverSnapshotHash: conflict.serverSnapshotHash,
      })
      await this.outbox.discardConflict(accountId, conflictId)
      return this.run({ manual: true })
    }

    let serverVersion = conflict.serverVersion
    let serverSnapshotHash = conflict.serverSnapshotHash
    let serverState = conflict.serverState
    if (this.fetchCurrent !== undefined) {
      let current: SyncCurrentSnapshot | null
      try {
        current = await this.fetchCurrent(conflict.operation, { accountId })
      } catch (error) {
        this.connection?.reportFailure(error)
        this.connection?.setLastSyncError(errorMessageOf(error))
        throw error
      }
      if (current !== null) {
        if ('version' in current) serverVersion = current.version ?? null
        if ('snapshotHash' in current) {
          serverSnapshotHash = current.snapshotHash ?? null
        }
        if ('state' in current) serverState = current.state
      } else {
        serverVersion = null
        serverSnapshotHash = null
        serverState = null
      }
    }
    await this.applyServerSnapshot({
      accountId,
      operation: conflict.operation,
      reason: 'conflict-reload',
      serverState,
      serverVersion,
      serverSnapshotHash,
    })
    if (resolution.keepLocal === true) {
      await this.outbox.requeueConflict(accountId, conflictId, {
        baseVersion: serverVersion,
        baseSnapshotHash: serverSnapshotHash,
        baseState: serverState,
      })
    } else {
      await this.outbox.discardConflict(accountId, conflictId)
    }
    return this.run({ manual: true })
  }
}

export function createSyncRunner(options: SyncRunnerOptions): SyncRunner {
  return new SyncRunner(options)
}
