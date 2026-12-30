import {
  createConnectionMonitor,
  type ConnectionEnvironment,
  type ConnectionMonitor,
} from './connection'
import {
  createInMemoryOfflineStore,
  createIndexedDbOfflineStore,
  createOfflineSession,
  type OfflineLocalStore,
} from './persistence'
import { createOutboxStore, type OutboxStore } from './outbox'
import {
  createSyncRunner,
  type SyncExecutor,
  type SyncFetchCurrent,
  type SyncRunSummary,
  type SyncRunner,
  type SyncTransport,
  type SyncTriggerEnvironment,
  type OperationSuccessUpdate,
  type ServerSnapshotUpdate,
} from './syncRunner'
import type {
  NewOutboxOperation,
  OfflineConflict,
  OfflineSession,
  OfflineUser,
  OutboxOperation,
  OutboxOperationKind,
} from './types'

export type OfflineEngineOptions = {
  store?: OfflineLocalStore
  accountId?: string | (() => string | null)
  connection?: ConnectionMonitor
  connectionEnvironment?: ConnectionEnvironment
  healthCheck?: () => Promise<boolean>
  outbox?: OutboxStore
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

export type OfflineEngine = {
  store: OfflineLocalStore
  outbox: OutboxStore
  connection: ConnectionMonitor
  sync: SyncRunner
  activeAccountId(): string | null
  saveSession(user: OfflineUser, savedAt?: string): Promise<OfflineSession>
  readSession(accountId?: string): Promise<OfflineSession | null>
  readLatestSession(): Promise<OfflineSession | null>
  writeSection<T>(key: string, value: T): Promise<void>
  readSection<T>(key: string): Promise<T | null>
  listSections(): Promise<Array<{ key: string; value: unknown }>>
  enqueue(input: NewOutboxOperation): Promise<OutboxOperation>
  clearAccount(accountId?: string): Promise<void>
  start(): Promise<SyncRunSummary>
  stop(): void
}

export function createOfflineEngine(
  options: OfflineEngineOptions = {},
): OfflineEngine {
  const store =
    options.store ??
    (typeof indexedDB === 'undefined'
      ? createInMemoryOfflineStore()
      : createIndexedDbOfflineStore())

  const resolveAccount = (): string | null => {
    const value = options.accountId
    if (typeof value === 'function') {
      const resolved = value()
      return typeof resolved === 'string' && resolved.trim() !== ''
        ? resolved
        : null
    }
    return typeof value === 'string' && value.trim() !== '' ? value : null
  }

  const connection =
    options.connection ??
    createConnectionMonitor({
      ...(options.connectionEnvironment !== undefined
        ? { environment: options.connectionEnvironment }
        : {}),
      ...(options.healthCheck !== undefined
        ? { healthCheck: options.healthCheck }
        : {}),
    })

  const outbox =
    options.outbox ??
    createOutboxStore(store, options.now !== undefined ? { now: options.now } : {})

  const sync = createSyncRunner({
    accountId: () => resolveAccount(),
    outbox,
    connection,
    ...(options.transport !== undefined
      ? { transport: options.transport }
      : {}),
    ...(options.executors !== undefined
      ? { executors: options.executors }
      : {}),
    ...(options.fetchCurrent !== undefined
      ? { fetchCurrent: options.fetchCurrent }
      : {}),
    ...(options.onOperationSuccess !== undefined
      ? { onOperationSuccess: options.onOperationSuccess }
      : {}),
    ...(options.onServerSnapshot !== undefined
      ? { onServerSnapshot: options.onServerSnapshot }
      : {}),
    ...(options.onAuthExpired !== undefined
      ? { onAuthExpired: options.onAuthExpired }
      : {}),
    ...(options.onConflict !== undefined
      ? { onConflict: options.onConflict }
      : {}),
    ...(options.now !== undefined ? { now: options.now } : {}),
    ...(options.backoffMs !== undefined
      ? { backoffMs: options.backoffMs }
      : {}),
    ...(options.environment !== undefined
      ? { environment: options.environment }
      : {}),
  })

  const requireAccount = (): string => {
    const accountId = resolveAccount()
    if (accountId === null) {
      throw new Error('No hay una cuenta activa para el almacenamiento offline')
    }
    return accountId
  }

  return {
    store,
    outbox,
    connection,
    sync,
    activeAccountId: () => resolveAccount(),
    saveSession: async (user, savedAt) => {
      const session = createOfflineSession(user, savedAt)
      await store.writeSession(session)
      return session
    },
    readSession: async (accountId) => {
      const target = accountId ?? resolveAccount()
      if (target === null) return null
      return store.readSession(target)
    },
    readLatestSession: async () => store.readLatestSession(),
    writeSection: async <T>(key: string, value: T): Promise<void> => {
      await store.writeSection(requireAccount(), key, value)
    },
    readSection: async <T>(key: string): Promise<T | null> => {
      const accountId = resolveAccount()
      if (accountId === null) return null
      return store.readSection<T>(accountId, key)
    },
    listSections: async () => {
      const accountId = resolveAccount()
      if (accountId === null) return []
      return store.listSections(accountId)
    },
    enqueue: async (input) => {
      const accountId = requireAccount()
      const operation = await outbox.enqueue(accountId, input)
      await sync.refreshPendingCount()
      return operation
    },
    clearAccount: async (accountId) => {
      const target = accountId ?? requireAccount()
      await store.clearAccount(target)
    },
    start: async () => sync.start(),
    stop: () => {
      sync.stop()
      connection.stop()
    },
  }
}
