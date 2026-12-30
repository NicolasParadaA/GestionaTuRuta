export type {
  ConflictInfo,
  ConflictReason,
  NewOutboxOperation,
  OfflineAccountRecords,
  OfflineCollection,
  OfflineConflict,
  OfflineRecord,
  OfflineSession,
  OfflineStoreKind,
  OfflineTransaction,
  OfflineTransactionPlan,
  OfflineUser,
  OfflineWrite,
  OperationBase,
  OutboxChange,
  OutboxChangeListener,
  OutboxOperation,
  OutboxOperationKind,
  OutboxOperationStatus,
} from './types'
export { offlineCollections, outboxOperationKinds } from './types'

export {
  OFFLINE_DB_NAME,
  OFFLINE_DB_VERSION,
  createIndexedDbOfflineStore,
  createInMemoryOfflineStore,
  createOfflineSession,
  type IndexedDbStoreOptions,
  type OfflineLocalStore,
} from './persistence'

export {
  OutboxStore,
  createOutboxStore,
  type OutboxOperationPatch,
  type OutboxOperationUpdate,
  type OutboxStoreOptions,
} from './outbox'

export {
  ConnectionMonitor,
  createApiHealthProbe,
  createBrowserConnectionEnvironment,
  createConnectionMonitor,
  type ApiHealthProbeOptions,
  type ConnectionEnvironment,
  type ConnectionMonitorOptions,
  type ConnectionStatus,
  type OfflineConnectionSnapshot,
} from './connection'

export {
  SyncRunner,
  createBrowserSyncTriggerEnvironment,
  createSyncRunner,
  defaultBackoffMs,
  snapshotHashOf,
  type ConflictResolution,
  type OperationSuccessUpdate,
  type ServerSnapshotUpdate,
  type SyncCurrentSnapshot,
  type SyncExecutor,
  type SyncFetchCurrent,
  type SyncRunOptions,
  type SyncRunSummary,
  type SyncRunnerOptions,
  type SyncSkipReason,
  type SyncTransport,
  type SyncTransportRequest,
  type SyncTransportResponse,
  type SyncTriggerEnvironment,
} from './syncRunner'

export {
  createOfflineEngine,
  type OfflineEngine,
  type OfflineEngineOptions,
} from './engine'

export {
  getActiveConnectionMonitor,
  reportHttpFailure,
  reportHttpResponse,
  reportHttpSuccess,
  setActiveConnectionMonitor,
  type ConnectionReporter,
} from './httpReporter'

export {
  createOfflineCore,
  getActiveOfflineAccountId,
  getDefaultOfflineCore,
  resetDefaultOfflineCoreForTests,
  setActiveOfflineAccountId,
  setDefaultOfflineCoreForTests,
  type OfflineCore,
  type OfflineCoreOptions,
  type OfflineSessionState,
} from './core'

export {
  useActiveOfflineAccountId,
  useOfflineSessionState,
} from './useOfflineAccount'

export {
  useOfflineStatus,
  type OfflineStatusSource,
} from './useOfflineStatus'
