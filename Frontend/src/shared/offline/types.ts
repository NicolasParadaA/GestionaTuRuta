/**
 * Tipos compartidos del motor offline.
 *
 * La sesión local guarda únicamente los metadatos públicos del usuario autenticado (la misma
 * forma que `AuthUser`); nunca cookies, tokens ni secretos. El outbox y los conflictos se
 * aíslan siempre por `accountId`.
 */

export type OfflineUser = {
  id: string
  name: string
  email: string
  role: string
  emailVerified: boolean
}

export type OfflineSession = {
  accountId: string
  user: OfflineUser
  savedAt: string
}

export const offlineCollections = ['sessions', 'sections', 'outbox', 'conflicts'] as const

export type OfflineCollection = (typeof offlineCollections)[number]

export type OfflineRecord<T = unknown> = {
  key: string
  value: T
}

export type OfflineAccountRecords = {
  sessions: OfflineRecord<unknown>[]
  sections: OfflineRecord<unknown>[]
  outbox: OfflineRecord<unknown>[]
  conflicts: OfflineRecord<unknown>[]
}

export type OfflineWrite =
  | { action: 'put'; collection: OfflineCollection; key: string; value: unknown }
  | { action: 'delete'; collection: OfflineCollection; key: string }

export type OfflineTransactionPlan<T> = {
  result: T
  writes: OfflineWrite[]
}

/** Actualización síncrona y atómica sobre los registros de una cuenta. */
export type OfflineTransaction<T> = (records: OfflineAccountRecords) => OfflineTransactionPlan<T>

export type OfflineStoreKind = 'memory' | 'indexeddb'

export const outboxOperationKinds = [
  'trip.create',
  'trip.update',
  'trip.finish',
  'trip.reopen',
  'trip-expenses.replace',
  'expense.replaceAll',
  'trip.trash',
  'trip.restore',
  'trip.purge',
  'credit.paid',
] as const

export type OutboxOperationKind = (typeof outboxOperationKinds)[number]

export type OutboxOperationStatus = 'pending' | 'syncing' | 'failed'

export type OperationBase = {
  baseVersion: string | number | null
  baseSnapshotHash: string | null
  baseState: unknown
}

export type OutboxOperation<K extends OutboxOperationKind = OutboxOperationKind> = {
  opId: string
  accountId: string
  kind: K
  entityId: string
  payload: unknown
  baseVersion: string | number | null
  baseSnapshotHash: string | null
  baseState: unknown
  /** Huella del estado local esperado tras aplicar la operación (idempotencia optimista). */
  expectedAfterHash: string | null
  expectedAfterState: unknown
  createdAt: string
  retries: number
  status: OutboxOperationStatus
  /** Orden FIFO monotónico por cuenta; se asigna al encolar. */
  sequence: number
  lastAttemptAt: string | null
  nextAttemptAt: string | null
  lastError: string | null
}

export type NewOutboxOperation = {
  opId?: string
  kind: OutboxOperationKind
  entityId: string
  payload: unknown
  baseVersion?: string | number | null
  baseSnapshotHash?: string | null
  baseState?: unknown
  expectedAfterHash?: string | null
  expectedAfterState?: unknown
  createdAt?: string
  retries?: number
  status?: OutboxOperationStatus
}

export type ConflictReason = 'base-mismatch' | 'http-409' | 'server-conflict'

export type OfflineConflict = {
  conflictId: string
  accountId: string
  operation: OutboxOperation
  reason: ConflictReason
  serverState: unknown
  serverVersion: string | number | null
  serverSnapshotHash: string | null
  detectedAt: string
  message: string | null
}

export type ConflictInfo = {
  reason?: ConflictReason
  serverState?: unknown
  serverVersion?: string | number | null
  serverSnapshotHash?: string | null
  message?: string | null
  detectedAt?: string
}

export type OutboxChange =
  | 'enqueue'
  | 'remove'
  | 'update'
  | 'conflict'
  | 'requeue-conflict'
  | 'discard-conflict'
  | 'clear'

export type OutboxChangeListener = (
  accountId: string,
  change: OutboxChange,
) => void
