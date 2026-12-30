import { RequestError } from '../api/errors'

export type ConnectionStatus = 'online' | 'offline' | 'server_unavailable'

export type OfflineConnectionSnapshot = {
  /** `offline` = cliente sin red; `server_unavailable` = navegador en línea pero API caída. */
  status: ConnectionStatus
  browserOnline: boolean
  syncing: boolean
  pendingCount: number
  lastSyncError: string | null
}

export type ConnectionEnvironment = {
  isOnline(): boolean
  onOnline(listener: () => void): () => void
  onOffline(listener: () => void): () => void
}

export type ConnectionMonitorOptions = {
  environment?: ConnectionEnvironment
  /** Sonda opcional (por ejemplo GET /health). Devolver true confirma servidor disponible. */
  healthCheck?: () => Promise<boolean>
}

export function createBrowserConnectionEnvironment(): ConnectionEnvironment {
  return {
    isOnline: () =>
      typeof navigator === 'undefined' ? true : navigator.onLine !== false,
    onOnline: (listener) => {
      if (typeof window === 'undefined') return () => {}
      window.addEventListener('online', listener)
      return () => window.removeEventListener('online', listener)
    },
    onOffline: (listener) => {
      if (typeof window === 'undefined') return () => {}
      window.addEventListener('offline', listener)
      return () => window.removeEventListener('offline', listener)
    },
  }
}

export type ApiHealthProbeOptions = {
  url?: string
  timeoutMs?: number
  fetchImpl?: typeof fetch
}

/**
 * Sonda de salud de la API. `GET /health` responde 200 cuando el proceso está vivo; se usa
 * desde el monitor de conexión para distinguir servidor caído de cliente sin internet.
 */
export function createApiHealthProbe(
  options: ApiHealthProbeOptions = {},
): () => Promise<boolean> {
  const url = options.url ?? '/health'
  const timeoutMs = options.timeoutMs ?? 5_000
  const fetchImpl = options.fetchImpl ?? globalThis.fetch

  return async () => {
    if (typeof fetchImpl !== 'function') return false
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    try {
      const response = await fetchImpl(url, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        cache: 'no-store',
        signal: controller.signal,
      })
      return response.ok
    } catch {
      return false
    } finally {
      clearTimeout(timer)
    }
  }
}

export class ConnectionMonitor {
  private readonly environment: ConnectionEnvironment
  private readonly healthCheck: (() => Promise<boolean>) | undefined
  private readonly listeners = new Set<() => void>()
  private readonly manualRetryListeners = new Set<() => void>()
  private readonly detach: Array<() => void> = []
  private started = false
  private browserOnline: boolean
  private serverReachable = true
  private syncing = false
  private pendingCount = 0
  private lastSyncError: string | null = null
  private healthCheckEpoch = 0
  private snapshot: OfflineConnectionSnapshot

  constructor(options: ConnectionMonitorOptions = {}) {
    this.environment = options.environment ?? createBrowserConnectionEnvironment()
    this.healthCheck = options.healthCheck
    this.browserOnline = this.environment.isOnline()
    this.snapshot = this.buildSnapshot()
  }

  private buildSnapshot(): OfflineConnectionSnapshot {
    const status: ConnectionStatus = !this.browserOnline
      ? 'offline'
      : this.serverReachable
        ? 'online'
        : 'server_unavailable'
    return {
      status,
      browserOnline: this.browserOnline,
      syncing: this.syncing,
      pendingCount: this.pendingCount,
      lastSyncError: this.lastSyncError,
    }
  }

  private publish(): void {
    const next = this.buildSnapshot()
    const current = this.snapshot
    if (
      current.status === next.status &&
      current.browserOnline === next.browserOnline &&
      current.syncing === next.syncing &&
      current.pendingCount === next.pendingCount &&
      current.lastSyncError === next.lastSyncError
    ) {
      return
    }
    this.snapshot = next
    for (const listener of [...this.listeners]) {
      try {
        listener()
      } catch {
        // Un suscriptor no debe tumbar la clasificación de conexión.
      }
    }
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  readonly getSnapshot = (): OfflineConnectionSnapshot => this.snapshot

  start(): void {
    if (this.started) return
    this.started = true
    this.browserOnline = this.environment.isOnline()
    this.publish()
    this.detach.push(
      this.environment.onOnline(() => {
        this.browserOnline = true
        this.publish()
        if (this.healthCheck !== undefined) {
          void this.checkHealth()
        }
      }),
      this.environment.onOffline(() => {
        this.browserOnline = false
        this.publish()
      }),
    )
  }

  stop(): void {
    if (!this.started) return
    this.started = false
    for (const detach of this.detach.splice(0)) detach()
  }

  reportBrowserOnline(online: boolean): void {
    this.browserOnline = online
    this.publish()
  }

  /** Actualiza el estado tras cualquier respuesta HTTP de la API. */
  reportResponse(response: { status: number }): void {
    this.healthCheckEpoch += 1
    this.browserOnline = this.environment.isOnline()
    const serverUnavailable = response.status >= 500 || response.status === 408
    this.serverReachable = !serverUnavailable
    this.publish()
  }

  /** Actualiza el estado tras un fallo de red, timeout o sonda de salud. */
  reportFailure(error: unknown): void {
    this.healthCheckEpoch += 1
    const kind =
      error instanceof RequestError
        ? error.kind
        : error instanceof Error &&
            (error.name === 'TimeoutError' || error.name === 'AbortError')
          ? 'timeout'
          : 'network'
    const clientOffline = kind === 'offline' || !this.environment.isOnline()
    this.browserOnline = !clientOffline
    if (clientOffline) {
      this.publish()
      return
    }
    if (
      error instanceof RequestError &&
      error.kind === 'http' &&
      error.status !== undefined &&
      error.status < 500
    ) {
      this.serverReachable = true
      this.publish()
      return
    }
    this.serverReachable = false
    this.publish()
  }

  reportSuccess(): void {
    this.browserOnline = this.environment.isOnline()
    this.serverReachable = true
    this.publish()
  }

  setSyncing(syncing: boolean): void {
    this.syncing = syncing
    this.publish()
  }

  setPendingCount(count: number): void {
    this.pendingCount = Number.isFinite(count) ? Math.max(0, Math.trunc(count)) : 0
    this.publish()
  }

  setLastSyncError(message: string | null): void {
    this.lastSyncError = message
    this.publish()
  }

  async checkHealth(): Promise<boolean> {
    if (!this.environment.isOnline()) {
      this.browserOnline = false
      this.publish()
      return false
    }
    this.browserOnline = true
    if (this.healthCheck === undefined) {
      this.publish()
      return this.serverReachable
    }
    const epoch = ++this.healthCheckEpoch
    let healthy = false
    try {
      healthy = await this.healthCheck()
    } catch {
      healthy = false
    }
    if (epoch !== this.healthCheckEpoch) return this.serverReachable
    if (!this.environment.isOnline()) {
      this.browserOnline = false
      this.publish()
      return false
    }
    this.serverReachable = healthy
    this.publish()
    return healthy
  }

  readonly onManualRetry = (listener: () => void): (() => void) => {
    this.manualRetryListeners.add(listener)
    return () => {
      this.manualRetryListeners.delete(listener)
    }
  }

  /** Dispara un reintento manual (botón o llamada desde la interfaz). */
  requestManualRetry(): void {
    for (const listener of [...this.manualRetryListeners]) {
      try {
        listener()
      } catch {
        // El reintento es una notificación; un manejador no debe afectar a los demás.
      }
    }
  }
}

export function createConnectionMonitor(
  options: ConnectionMonitorOptions = {},
): ConnectionMonitor {
  return new ConnectionMonitor(options)
}
