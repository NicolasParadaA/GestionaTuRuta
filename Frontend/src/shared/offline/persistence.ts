import {
  offlineCollections,
  type OfflineAccountRecords,
  type OfflineCollection,
} from './types'
import type {
  OfflineRecord,
  OfflineSession,
  OfflineStoreKind,
  OfflineTransaction,
  OfflineUser,
  OfflineWrite,
} from './types'

export const OFFLINE_DB_NAME = 'gestion-rutas-offline'
export const OFFLINE_DB_VERSION = 1

export interface OfflineLocalStore {
  readonly kind: OfflineStoreKind
  readSession(accountId: string): Promise<OfflineSession | null>
  readLatestSession(): Promise<OfflineSession | null>
  writeSession(session: OfflineSession): Promise<void>
  deleteSession(accountId: string): Promise<void>
  readSection<T>(accountId: string, key: string): Promise<T | null>
  writeSection<T>(accountId: string, key: string, value: T): Promise<void>
  deleteSection(accountId: string, key: string): Promise<void>
  listSections(accountId: string): Promise<Array<{ key: string; value: unknown }>>
  getRecord<T>(accountId: string, collection: OfflineCollection, key: string): Promise<T | null>
  putRecord<T>(accountId: string, collection: OfflineCollection, key: string, value: T): Promise<void>
  deleteRecord(accountId: string, collection: OfflineCollection, key: string): Promise<void>
  listRecords<T>(accountId: string, collection: OfflineCollection): Promise<OfflineRecord<T>[]>
  transact<T>(accountId: string, update: OfflineTransaction<T>): Promise<T>
  clearAccount(accountId: string): Promise<void>
  close(): void
}

type StoredRecord = {
  accountId: string
  key: string
  value: unknown
  updatedAt: string
}

type AllAccountRecord<T> = {
  accountId: string
  key: string
  value: T
}

interface OfflineStorageBackend {
  get<T>(accountId: string, collection: OfflineCollection, key: string): Promise<T | null>
  put<T>(accountId: string, collection: OfflineCollection, key: string, value: T): Promise<void>
  delete(accountId: string, collection: OfflineCollection, key: string): Promise<void>
  list<T>(accountId: string, collection: OfflineCollection): Promise<OfflineRecord<T>[]>
  listAll<T>(collection: OfflineCollection): Promise<AllAccountRecord<T>[]>
  transact<T>(accountId: string, update: OfflineTransaction<T>): Promise<T>
  clearAccount(accountId: string): Promise<void>
  close(): void
}

function cloneValue<T>(value: T): T {
  return structuredClone(value)
}

function sanitizeUser(user: OfflineUser): OfflineUser {
  if (typeof user !== 'object' || user === null) {
    throw new TypeError('Usuario de sesión inválido')
  }
  if (typeof user.id !== 'string' || user.id.trim() === '') {
    throw new TypeError('Usuario de sesión inválido: falta id')
  }
  if (typeof user.name !== 'string') {
    throw new TypeError('Usuario de sesión inválido: falta nombre')
  }
  if (typeof user.email !== 'string' || user.email.trim() === '') {
    throw new TypeError('Usuario de sesión inválido: falta correo')
  }
  if (typeof user.role !== 'string' || user.role.trim() === '') {
    throw new TypeError('Usuario de sesión inválido: falta rol')
  }
  if (typeof user.emailVerified !== 'boolean') {
    throw new TypeError('Usuario de sesión inválido: emailVerified')
  }
  // Copia explícita: aunque llegue un objeto más amplio, solo persisten estos metadatos AuthUser.
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    emailVerified: user.emailVerified,
  }
}

function sanitizeSession(session: OfflineSession): OfflineSession {
  if (typeof session !== 'object' || session === null) {
    throw new TypeError('Sesión local inválida')
  }
  const user = sanitizeUser(session.user)
  if (typeof session.accountId !== 'string' || session.accountId !== user.id) {
    throw new Error('La cuenta de la sesión debe coincidir con el usuario')
  }
  if (typeof session.savedAt !== 'string' || session.savedAt.trim() === '') {
    throw new TypeError('Sesión local inválida: falta savedAt')
  }
  return { accountId: user.id, user, savedAt: session.savedAt }
}

function trySanitizeStoredSession(accountId: string, value: unknown): OfflineSession | null {
  if (typeof value !== 'object' || value === null) return null
  const record = value as Partial<OfflineSession>
  if (record.accountId !== accountId) return null
  try {
    return sanitizeSession(record as OfflineSession)
  } catch {
    return null
  }
}

export function createOfflineSession(
  user: OfflineUser,
  savedAt: string = new Date().toISOString(),
): OfflineSession {
  const safeUser = sanitizeUser(user)
  return sanitizeSession({ accountId: safeUser.id, user: safeUser, savedAt })
}

function sessionTimestamp(savedAt: string): number {
  const parsed = Date.parse(savedAt)
  return Number.isNaN(parsed) ? 0 : parsed
}

function createStore(
  backend: OfflineStorageBackend,
  kind: OfflineStoreKind,
): OfflineLocalStore {
  const store: OfflineLocalStore = {
    kind,
    readSession: async (accountId) => {
      const value = await backend.get<OfflineSession>(accountId, 'sessions', accountId)
      return value === null ? null : trySanitizeStoredSession(accountId, value)
    },
    readLatestSession: async () => {
      const records = await backend.listAll<OfflineSession>('sessions')
      let latest: OfflineSession | null = null
      for (const record of records) {
        const candidate = trySanitizeStoredSession(record.accountId, record.value)
        if (candidate === null) continue
        if (latest === null) {
          latest = candidate
          continue
        }
        const candidateTime = sessionTimestamp(candidate.savedAt)
        const latestTime = sessionTimestamp(latest.savedAt)
        if (
          candidateTime > latestTime ||
          (candidateTime === latestTime && candidate.accountId > latest.accountId)
        ) {
          latest = candidate
        }
      }
      return latest
    },
    writeSession: async (session) => {
      const safe = sanitizeSession(session)
      await backend.put(safe.accountId, 'sessions', safe.accountId, safe)
    },
    deleteSession: async (accountId) => {
      await backend.delete(accountId, 'sessions', accountId)
    },
    readSection: async <T>(accountId: string, key: string): Promise<T | null> =>
      backend.get<T>(accountId, 'sections', key),
    writeSection: async <T>(accountId: string, key: string, value: T): Promise<void> => {
      await backend.put(accountId, 'sections', key, value)
    },
    deleteSection: async (accountId, key) => {
      await backend.delete(accountId, 'sections', key)
    },
    listSections: async (accountId) =>
      (await backend.list(accountId, 'sections')).map((record) => ({
        key: record.key,
        value: record.value,
      })),
    getRecord: async <T>(
      accountId: string,
      collection: OfflineCollection,
      key: string,
    ): Promise<T | null> => backend.get<T>(accountId, collection, key),
    putRecord: async <T>(
      accountId: string,
      collection: OfflineCollection,
      key: string,
      value: T,
    ): Promise<void> => {
      await backend.put(accountId, collection, key, value)
    },
    deleteRecord: async (accountId, collection, key) => {
      await backend.delete(accountId, collection, key)
    },
    listRecords: async <T>(accountId: string, collection: OfflineCollection) =>
      backend.list<T>(accountId, collection),
    transact: async <T>(accountId: string, update: OfflineTransaction<T>): Promise<T> =>
      backend.transact(accountId, update),
    clearAccount: async (accountId) => {
      await backend.clearAccount(accountId)
    },
    close: () => {
      backend.close()
    },
  }
  return store
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () =>
      reject(request.error ?? new Error('IndexedDB request failed'))
  })
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onerror = () =>
      reject(transaction.error ?? new Error('IndexedDB transaction failed'))
    transaction.onabort = () =>
      reject(transaction.error ?? new Error('IndexedDB transaction aborted'))
  })
}

function openDatabase(
  factory: IDBFactory,
  dbName: string,
  version: number,
): Promise<IDBDatabase> {
  return new Promise<IDBDatabase>((resolve, reject) => {
    let request: IDBOpenDBRequest
    try {
      request = factory.open(dbName, version)
    } catch (error) {
      reject(error instanceof Error ? error : new Error('IndexedDB open failed'))
      return
    }
    request.onupgradeneeded = () => {
      const database = request.result
      const upgradeTransaction = request.transaction
      if (upgradeTransaction === null) return
      for (const collection of offlineCollections) {
        let objectStore: IDBObjectStore
        if (database.objectStoreNames.contains(collection)) {
          objectStore = upgradeTransaction.objectStore(collection)
        } else {
          objectStore = database.createObjectStore(collection, {
            keyPath: ['accountId', 'key'],
          })
        }
        if (!objectStore.indexNames.contains('byAccount')) {
          objectStore.createIndex('byAccount', 'accountId', { unique: false })
        }
      }
    }
    let blocked = false
    request.onsuccess = () => {
      if (blocked) {
        request.result.close()
        return
      }
      resolve(request.result)
    }
    request.onerror = () =>
      reject(request.error ?? new Error('IndexedDB open failed'))
    request.onblocked = () => {
      blocked = true
      reject(new Error('IndexedDB upgrade blocked by another connection'))
    }
  })
}

function createIndexedDbBackend(options: {
  dbName?: string
  version?: number
  indexedDb?: IDBFactory
}): OfflineStorageBackend {
  const dbName = options.dbName ?? OFFLINE_DB_NAME
  const version = options.version ?? OFFLINE_DB_VERSION
  let database: IDBDatabase | null = null
  let openPromise: Promise<IDBDatabase> | null = null

  const open = (): Promise<IDBDatabase> => {
    if (database !== null) return Promise.resolve(database)
    if (openPromise !== null) return openPromise
    const factory =
      options.indexedDb ??
      (typeof indexedDB === 'undefined' ? undefined : indexedDB)
    if (factory === undefined) {
      return Promise.reject(
        new Error('IndexedDB no está disponible en este entorno'),
      )
    }
    openPromise = openDatabase(factory, dbName, version).then(
      (databaseInstance) => {
        database = databaseInstance
        databaseInstance.onversionchange = () => {
          databaseInstance.close()
          if (database === databaseInstance) database = null
          openPromise = null
        }
        return databaseInstance
      },
      (error: unknown) => {
        openPromise = null
        throw error
      },
    )
    return openPromise
  }

  const backend: OfflineStorageBackend = {
    get: async <T>(
      accountId: string,
      collection: OfflineCollection,
      key: string,
    ): Promise<T | null> => {
      const db = await open()
      const transaction = db.transaction(collection, 'readonly')
      const done = transactionDone(transaction)
      const request = transaction
        .objectStore(collection)
        .get([accountId, key]) as IDBRequest<StoredRecord | undefined>
      const [record] = await Promise.all([requestToPromise(request), done])
      return record === undefined ? null : cloneValue(record.value as T)
    },
    put: async <T>(
      accountId: string,
      collection: OfflineCollection,
      key: string,
      value: T,
    ): Promise<void> => {
      const db = await open()
      const transaction = db.transaction(collection, 'readwrite')
      const done = transactionDone(transaction)
      const record: StoredRecord = {
        accountId,
        key,
        value,
        updatedAt: new Date().toISOString(),
      }
      const request = transaction.objectStore(collection).put(record)
      await Promise.all([requestToPromise(request), done])
    },
    delete: async (
      accountId: string,
      collection: OfflineCollection,
      key: string,
    ): Promise<void> => {
      const db = await open()
      const transaction = db.transaction(collection, 'readwrite')
      const done = transactionDone(transaction)
      const request = transaction.objectStore(collection).delete([accountId, key])
      await Promise.all([requestToPromise(request), done])
    },
    list: async <T>(
      accountId: string,
      collection: OfflineCollection,
    ): Promise<OfflineRecord<T>[]> => {
      const db = await open()
      const transaction = db.transaction(collection, 'readonly')
      const done = transactionDone(transaction)
      const request = transaction
        .objectStore(collection)
        .index('byAccount')
        .getAll(accountId) as IDBRequest<StoredRecord[]>
      const [records] = await Promise.all([requestToPromise(request), done])
      return records.map((record) => ({
        key: record.key,
        value: cloneValue(record.value as T),
      }))
    },
    listAll: async <T>(
      collection: OfflineCollection,
    ): Promise<AllAccountRecord<T>[]> => {
      const db = await open()
      const transaction = db.transaction(collection, 'readonly')
      const done = transactionDone(transaction)
      const request = transaction
        .objectStore(collection)
        .getAll() as IDBRequest<StoredRecord[]>
      const [records] = await Promise.all([requestToPromise(request), done])
      return records.map((record) => ({
        accountId: record.accountId,
        key: record.key,
        value: cloneValue(record.value as T),
      }))
    },
    transact: async <T>(
      accountId: string,
      update: OfflineTransaction<T>,
    ): Promise<T> => {
      const db = await open()
      return new Promise<T>((resolve, reject) => {
        let transaction: IDBTransaction
        try {
          transaction = db.transaction([...offlineCollections], 'readwrite')
        } catch (error) {
          reject(error instanceof Error ? error : new Error('IndexedDB transaction failed'))
          return
        }
        const accountRecords: OfflineAccountRecords = {
          sessions: [],
          sections: [],
          outbox: [],
          conflicts: [],
        }
        let loaded = 0
        let settled = false
        let result!: T

        const fail = (error: unknown): void => {
          if (settled) return
          settled = true
          reject(error instanceof Error ? error : new Error(String(error)))
        }

        transaction.oncomplete = () => {
          if (settled) return
          settled = true
          resolve(result)
        }
        transaction.onerror = () =>
          fail(transaction.error ?? new Error('IndexedDB transaction failed'))
        transaction.onabort = () =>
          fail(transaction.error ?? new Error('IndexedDB transaction aborted'))

        for (const collection of offlineCollections) {
          const request = transaction
            .objectStore(collection)
            .index('byAccount')
            .getAll(accountId) as IDBRequest<StoredRecord[]>
          request.onerror = () =>
            fail(request.error ?? new Error('IndexedDB request failed'))
          request.onsuccess = () => {
            if (settled) return
            accountRecords[collection] = request.result.map((record) => ({
              key: record.key,
              value: record.value,
            }))
            loaded += 1
            if (loaded !== offlineCollections.length) return
            try {
              const plan = update(accountRecords)
              result = plan.result
              // Las escrituras se emiten de forma síncrona dentro del evento success para
              // mantener activa la transacción readwrite.
              for (const write of plan.writes) {
                const objectStore = transaction.objectStore(write.collection)
                if (write.action === 'put') {
                  const record: StoredRecord = {
                    accountId,
                    key: write.key,
                    value: write.value,
                    updatedAt: new Date().toISOString(),
                  }
                  objectStore.put(record)
                } else {
                  objectStore.delete([accountId, write.key])
                }
              }
            } catch (error) {
              try {
                transaction.abort()
              } catch {
                // La transacción ya pudo abortar sola.
              }
              fail(error)
            }
          }
        }
      })
    },
    clearAccount: async (accountId: string): Promise<void> => {
      await backend.transact<void>(accountId, (records) => {
        const writes: OfflineWrite[] = []
        for (const collection of offlineCollections) {
          for (const record of records[collection]) {
            writes.push({ action: 'delete', collection, key: record.key })
          }
        }
        return { result: undefined, writes }
      })
    },
    close: () => {
      if (database !== null) {
        database.close()
        database = null
      }
      openPromise = null
    },
  }
  return backend
}

type AccountMemory = {
  [C in OfflineCollection]: Map<string, unknown>
}

function emptyAccountMemory(): AccountMemory {
  return {
    sessions: new Map<string, unknown>(),
    sections: new Map<string, unknown>(),
    outbox: new Map<string, unknown>(),
    conflicts: new Map<string, unknown>(),
  }
}

function createMemoryBackend(): OfflineStorageBackend {
  const accounts = new Map<string, AccountMemory>()
  const locks = new Map<string, Promise<void>>()

  const accountOf = (accountId: string): AccountMemory => {
    let account = accounts.get(accountId)
    if (account === undefined) {
      account = emptyAccountMemory()
      accounts.set(accountId, account)
    }
    return account
  }

  const withLock = <T>(
    accountId: string,
    task: () => T | Promise<T>,
  ): Promise<T> => {
    const previous = locks.get(accountId) ?? Promise.resolve()
    let release!: () => void
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const queued = previous.then(() => gate)
    locks.set(accountId, queued)
    return (async () => {
      await previous
      try {
        return await task()
      } finally {
        release()
        if (locks.get(accountId) === queued) locks.delete(accountId)
      }
    })()
  }

  const backend: OfflineStorageBackend = {
    get: <T>(accountId: string, collection: OfflineCollection, key: string) =>
      withLock(accountId, () => {
        const account = accounts.get(accountId)
        const value = account?.[collection].get(key)
        return value === undefined ? null : cloneValue(value as T)
      }),
    put: <T>(
      accountId: string,
      collection: OfflineCollection,
      key: string,
      value: T,
    ) =>
      withLock(accountId, () => {
        accountOf(accountId)[collection].set(key, cloneValue(value))
      }),
    delete: (accountId: string, collection: OfflineCollection, key: string) =>
      withLock(accountId, () => {
        accounts.get(accountId)?.[collection].delete(key)
      }),
    list: <T>(accountId: string, collection: OfflineCollection) =>
      withLock(accountId, () => {
        const account = accounts.get(accountId)
        if (account === undefined) return []
        const records: OfflineRecord<T>[] = []
        for (const [key, value] of account[collection]) {
          records.push({ key, value: cloneValue(value as T) })
        }
        records.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
        return records
      }),
    listAll: async <T>(collection: OfflineCollection): Promise<AllAccountRecord<T>[]> => {
      const accountIds = [...accounts.keys()]
      const lists = await Promise.all(
        accountIds.map((accountId) =>
          withLock(accountId, () => {
            const account = accounts.get(accountId)
            if (account === undefined) return []
            const records: AllAccountRecord<T>[] = []
            for (const [key, value] of account[collection]) {
              records.push({ accountId, key, value: cloneValue(value as T) })
            }
            return records
          }),
        ),
      )
      return lists.flat()
    },
    transact: <T>(accountId: string, update: OfflineTransaction<T>): Promise<T> =>
      withLock(accountId, () => {
        const account = accountOf(accountId)
        const records: OfflineAccountRecords = {
          sessions: [],
          sections: [],
          outbox: [],
          conflicts: [],
        }
        for (const collection of offlineCollections) {
          for (const [key, value] of account[collection]) {
            records[collection].push({ key, value: cloneValue(value) })
          }
        }
        const plan = update(records)
        for (const write of plan.writes) {
          if (write.action === 'put') {
            account[write.collection].set(write.key, cloneValue(write.value))
          } else {
            account[write.collection].delete(write.key)
          }
        }
        return plan.result
      }),
    clearAccount: accountId =>
      withLock(accountId, () => {
        accounts.delete(accountId)
      }),
    close: () => {
      accounts.clear()
      locks.clear()
    },
  }
  return backend
}

export function createInMemoryOfflineStore(): OfflineLocalStore {
  return createStore(createMemoryBackend(), 'memory')
}

export type IndexedDbStoreOptions = {
  dbName?: string
  version?: number
  indexedDb?: IDBFactory
}

export function createIndexedDbOfflineStore(
  options: IndexedDbStoreOptions = {},
): OfflineLocalStore {
  return createStore(createIndexedDbBackend(options), 'indexeddb')
}
