import {
  createApiHealthProbe,
  createConnectionMonitor,
  type ConnectionEnvironment,
  type ConnectionMonitor,
} from './connection'
import { setActiveConnectionMonitor } from './httpReporter'
import { createOutboxStore, type OutboxStore } from './outbox'
import {
  createIndexedDbOfflineStore,
  createInMemoryOfflineStore,
  createOfflineSession,
  type OfflineLocalStore,
} from './persistence'
import type { OfflineSession, OfflineUser } from './types'

export type OfflineSessionState = {
  sessionExpired: boolean
  expiredAccountId: string | null
}

export type OfflineCoreOptions = {
  store?: OfflineLocalStore
  connection?: ConnectionMonitor
  connectionEnvironment?: ConnectionEnvironment
  healthCheck?: () => Promise<boolean>
  outbox?: OutboxStore
  now?: () => number
  /** Registra este monitor como receptor de los resultados HTTP de la app. */
  registerHttpMonitor?: boolean
}

export type OfflineCore = {
  store: OfflineLocalStore
  connection: ConnectionMonitor
  outbox: OutboxStore
  activeAccountId(): string | null
  setActiveAccountId(accountId: string | null): void
  subscribeAccount(listener: () => void): () => void
  saveSession(user: OfflineUser, savedAt?: string): Promise<OfflineSession>
  readSession(accountId?: string): Promise<OfflineSession | null>
  readLatestSession(): Promise<OfflineSession | null>
  readActiveOrLatestSession(): Promise<OfflineSession | null>
  deleteSessionOnly(accountId?: string): Promise<string | null>
  clearAccount(accountId?: string): Promise<string | null>
  markSessionExpired(accountId: string, expired?: boolean): void
  clearSessionExpired(): void
  getSessionState(): OfflineSessionState
  subscribeSessionState(listener: () => void): () => void
  close(): void
}

function createOfflineCoreInternal(options: OfflineCoreOptions = {}): OfflineCore {
  const store =
    options.store ??
    (typeof indexedDB === 'undefined'
      ? createInMemoryOfflineStore()
      : createIndexedDbOfflineStore())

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

  if (options.registerHttpMonitor === true) {
    setActiveConnectionMonitor(connection)
  }

  let activeAccountId: string | null = null
  const accountListeners = new Set<() => void>()
  const sessionListeners = new Set<() => void>()
  let sessionState: OfflineSessionState = {
    sessionExpired: false,
    expiredAccountId: null,
  }

  const notifyAccount = (): void => {
    for (const listener of [...accountListeners]) {
      try {
        listener()
      } catch {
        // Un suscriptor no debe afectar el estado ya actualizado.
      }
    }
  }

  const notifySession = (): void => {
    for (const listener of [...sessionListeners]) {
      try {
        listener()
      } catch {
        // Un suscriptor no debe afectar el estado ya actualizado.
      }
    }
  }

  const resolveTargetAccount = async (
    accountId?: string,
  ): Promise<string | null> => {
    if (typeof accountId === 'string' && accountId.trim() !== '') {
      return accountId
    }
    if (activeAccountId !== null) return activeAccountId
    const latest = await store.readLatestSession()
    return latest?.accountId ?? null
  }

  return {
    store,
    connection,
    outbox,
    activeAccountId: () => activeAccountId,
    setActiveAccountId: (accountId) => {
      const next =
        typeof accountId === 'string' && accountId.trim() !== ''
          ? accountId
          : null
      if (next === activeAccountId) return
      activeAccountId = next
      notifyAccount()
    },
    subscribeAccount: (listener) => {
      accountListeners.add(listener)
      return () => {
        accountListeners.delete(listener)
      }
    },
    saveSession: async (user, savedAt) => {
      const session = createOfflineSession(user, savedAt)
      await store.writeSession(session)
      if (activeAccountId !== session.accountId) {
        activeAccountId = session.accountId
        notifyAccount()
      }
      if (
        sessionState.sessionExpired &&
        sessionState.expiredAccountId === session.accountId
      ) {
        sessionState = { sessionExpired: false, expiredAccountId: null }
        notifySession()
      }
      return session
    },
    readSession: async (accountId) => {
      const target = accountId ?? activeAccountId
      if (target === null) return null
      return store.readSession(target)
    },
    readLatestSession: async () => store.readLatestSession(),
    readActiveOrLatestSession: async () => {
      if (activeAccountId !== null) {
        return store.readSession(activeAccountId)
      }
      return store.readLatestSession()
    },
    deleteSessionOnly: async (accountId) => {
      const target = await resolveTargetAccount(accountId)
      if (target === null) return null
      await store.deleteSession(target)
      return target
    },
    clearAccount: async (accountId) => {
      const target = await resolveTargetAccount(accountId)
      if (target === null) return null
      await outbox.clearAccount(target)
      if (activeAccountId === target) {
        activeAccountId = null
        notifyAccount()
      }
      if (
        sessionState.sessionExpired &&
        sessionState.expiredAccountId === target
      ) {
        sessionState = { sessionExpired: false, expiredAccountId: null }
        notifySession()
      }
      return target
    },
    markSessionExpired: (accountId, expired = true) => {
      const next: OfflineSessionState = expired
        ? { sessionExpired: true, expiredAccountId: accountId }
        : { sessionExpired: false, expiredAccountId: null }
      if (
        next.sessionExpired === sessionState.sessionExpired &&
        next.expiredAccountId === sessionState.expiredAccountId
      ) {
        return
      }
      sessionState = next
      notifySession()
    },
    clearSessionExpired: () => {
      if (!sessionState.sessionExpired && sessionState.expiredAccountId === null) {
        return
      }
      sessionState = { sessionExpired: false, expiredAccountId: null }
      notifySession()
    },
    getSessionState: () => sessionState,
    subscribeSessionState: (listener) => {
      sessionListeners.add(listener)
      return () => {
        sessionListeners.delete(listener)
      }
    },
    close: () => {
      connection.stop()
      store.close()
    },
  }
}

export function createOfflineCore(
  options: OfflineCoreOptions = {},
): OfflineCore {
  return createOfflineCoreInternal(options)
}

let defaultCore: OfflineCore | null = null

export function getDefaultOfflineCore(): OfflineCore {
  if (defaultCore === null) {
    defaultCore = createOfflineCore({
      registerHttpMonitor: true,
      healthCheck: createApiHealthProbe(),
    })
  }
  return defaultCore
}

/** Reemplaza el núcleo por defecto en pruebas; conserva el contrato público. */
export function setDefaultOfflineCoreForTests(core: OfflineCore | null): void {
  if (defaultCore !== null && defaultCore !== core) defaultCore.close()
  defaultCore = core
}

/** Descarta el núcleo por defecto y su monitor HTTP asociado (solo pruebas). */
export function resetDefaultOfflineCoreForTests(): void {
  if (defaultCore !== null) {
    defaultCore.close()
    defaultCore = null
  }
  setActiveConnectionMonitor(null)
}

export function getActiveOfflineAccountId(): string | null {
  return getDefaultOfflineCore().activeAccountId()
}

export function setActiveOfflineAccountId(accountId: string | null): void {
  getDefaultOfflineCore().setActiveAccountId(accountId)
}
