import { newId } from '../lib/id'
import type { OfflineLocalStore } from './persistence'
import {
  outboxOperationKinds,
  type ConflictInfo,
  type NewOutboxOperation,
  type OfflineConflict,
  type OfflineRecord,
  type OfflineWrite,
  type OperationBase,
  type OutboxChange,
  type OutboxChangeListener,
  type OutboxOperation,
  type OutboxOperationKind,
} from './types'

export type OutboxStoreOptions = {
  now?: () => number
  idFactory?: () => string
}

export type OutboxOperationPatch = Partial<
  Pick<
    OutboxOperation,
    | 'payload'
    | 'baseVersion'
    | 'baseSnapshotHash'
    | 'baseState'
    | 'expectedAfterHash'
    | 'expectedAfterState'
    | 'retries'
    | 'status'
    | 'lastAttemptAt'
    | 'nextAttemptAt'
    | 'lastError'
    | 'createdAt'
  >
>

export type OutboxOperationUpdate =
  | OutboxOperationPatch
  | ((operation: OutboxOperation) => OutboxOperationPatch)

type LocatedOperation = {
  record: OfflineRecord<unknown>
  operation: OutboxOperation
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function asOperation(value: unknown): OutboxOperation | null {
  if (!isRecord(value)) return null
  if (typeof value['opId'] !== 'string') return null
  if (typeof value['accountId'] !== 'string') return null
  if (typeof value['kind'] !== 'string') return null
  if (!(outboxOperationKinds as readonly string[]).includes(value['kind'])) return null
  if (typeof value['entityId'] !== 'string') return null
  return value as unknown as OutboxOperation
}

function asConflict(value: unknown): OfflineConflict | null {
  if (!isRecord(value)) return null
  if (typeof value['conflictId'] !== 'string') return null
  if (typeof value['accountId'] !== 'string') return null
  if (asOperation(value['operation']) === null) return null
  return value as unknown as OfflineConflict
}

function sortOperations(operations: OutboxOperation[]): OutboxOperation[] {
  return [...operations].sort((a, b) => {
    if (a.sequence !== b.sequence) return a.sequence - b.sequence
    if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? -1 : 1
    return a.opId < b.opId ? -1 : a.opId > b.opId ? 1 : 0
  })
}

function sortConflicts(conflicts: OfflineConflict[]): OfflineConflict[] {
  return [...conflicts].sort((a, b) => {
    if (a.detectedAt !== b.detectedAt) return a.detectedAt < b.detectedAt ? -1 : 1
    return a.conflictId < b.conflictId ? -1 : a.conflictId > b.conflictId ? 1 : 0
  })
}

function locateOperations(
  records: OfflineRecord<unknown>[],
): LocatedOperation[] {
  const located: LocatedOperation[] = []
  for (const record of records) {
    const operation = asOperation(record.value)
    if (operation !== null) located.push({ record, operation })
  }
  return located
}

function applyPatch(
  operation: OutboxOperation,
  patch: OutboxOperationPatch,
): OutboxOperation {
  const next: OutboxOperation = { ...operation }
  if ('payload' in patch) next.payload = patch.payload
  if (patch.baseVersion !== undefined) next.baseVersion = patch.baseVersion
  if (patch.baseSnapshotHash !== undefined) next.baseSnapshotHash = patch.baseSnapshotHash
  if ('baseState' in patch) next.baseState = patch.baseState
  if (patch.expectedAfterHash !== undefined) next.expectedAfterHash = patch.expectedAfterHash
  if ('expectedAfterState' in patch) next.expectedAfterState = patch.expectedAfterState
  if (patch.retries !== undefined) next.retries = patch.retries
  if (patch.status !== undefined) next.status = patch.status
  if ('lastAttemptAt' in patch) next.lastAttemptAt = patch.lastAttemptAt ?? null
  if ('nextAttemptAt' in patch) next.nextAttemptAt = patch.nextAttemptAt ?? null
  if ('lastError' in patch) next.lastError = patch.lastError ?? null
  if (patch.createdAt !== undefined) next.createdAt = patch.createdAt
  return next
}

export class OutboxStore {
  private readonly store: OfflineLocalStore
  private readonly now: () => number
  private readonly idFactory: () => string
  private readonly listeners = new Set<OutboxChangeListener>()

  constructor(store: OfflineLocalStore, options: OutboxStoreOptions = {}) {
    this.store = store
    this.now = options.now ?? (() => Date.now())
    this.idFactory = options.idFactory ?? newId
  }

  private notify(accountId: string, change: OutboxChange): void {
    for (const listener of [...this.listeners]) {
      try {
        listener(accountId, change)
      } catch {
        // Un suscriptor no debe impedir que la mutación ya confirmada siga su curso.
      }
    }
  }

  subscribe(listener: OutboxChangeListener): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  async enqueue(
    accountId: string,
    input: NewOutboxOperation,
  ): Promise<OutboxOperation> {
    if (typeof accountId !== 'string' || accountId.trim() === '') {
      throw new Error('accountId es obligatorio para encolar una operación')
    }
    if (!outboxOperationKinds.includes(input.kind)) {
      throw new Error(`Tipo de operación desconocido: ${String(input.kind)}`)
    }
    if (typeof input.entityId !== 'string' || input.entityId.trim() === '') {
      throw new Error('entityId es obligatorio para encolar una operación')
    }
    const opId = input.opId ?? this.idFactory()
    if (typeof opId !== 'string' || opId.trim() === '') {
      throw new Error('opId es obligatorio para encolar una operación')
    }
    const createdAt = input.createdAt ?? new Date(this.now()).toISOString()

    const operation = await this.store.transact<OutboxOperation>(accountId, (records) => {
      const operations = locateOperations(records.outbox).map((entry) => entry.operation)
      if (operations.some((existing) => existing.opId === opId)) {
        throw new Error(`La operación ${opId} ya existe en el outbox de ${accountId}`)
      }
      const maxSequence = operations.reduce(
        (max, existing) => Math.max(max, typeof existing.sequence === 'number' ? existing.sequence : 0),
        0,
      )
      const next: OutboxOperation = {
        opId,
        accountId,
        kind: input.kind as OutboxOperationKind,
        entityId: input.entityId,
        payload: input.payload,
        baseVersion: input.baseVersion ?? null,
        baseSnapshotHash: input.baseSnapshotHash ?? null,
        baseState: input.baseState ?? null,
        expectedAfterHash: input.expectedAfterHash ?? null,
        expectedAfterState: input.expectedAfterState ?? null,
        createdAt,
        retries: input.retries ?? 0,
        status: input.status ?? 'pending',
        sequence: maxSequence + 1,
        lastAttemptAt: null,
        nextAttemptAt: null,
        lastError: null,
      }
      const writes: OfflineWrite[] = [
        { action: 'put', collection: 'outbox', key: opId, value: next },
      ]
      return { result: next, writes }
    })
    this.notify(accountId, 'enqueue')
    return operation
  }

  async list(accountId: string): Promise<OutboxOperation[]> {
    const records = await this.store.listRecords<unknown>(accountId, 'outbox')
    const operations = locateOperations(records)
      .map((entry) => entry.operation)
      .filter((operation) => operation.accountId === accountId)
    return sortOperations(operations)
  }

  async get(accountId: string, opId: string): Promise<OutboxOperation | null> {
    const operation = await this.store.getRecord<OutboxOperation>(
      accountId,
      'outbox',
      opId,
    )
    if (operation === null) return null
    const parsed = asOperation(operation)
    return parsed !== null && parsed.accountId === accountId ? parsed : null
  }

  async head(accountId: string): Promise<OutboxOperation | null> {
    const operations = await this.list(accountId)
    return operations[0] ?? null
  }

  async countPending(accountId: string): Promise<number> {
    return (await this.list(accountId)).length
  }

  async listByEntity(
    accountId: string,
    entityId: string,
  ): Promise<OutboxOperation[]> {
    return (await this.list(accountId)).filter(
      (operation) => operation.entityId === entityId,
    )
  }

  async countPendingByEntity(
    accountId: string,
    entityId: string,
  ): Promise<number> {
    return (await this.listByEntity(accountId, entityId)).length
  }

  async pendingEntityIds(accountId: string): Promise<string[]> {
    const ids: string[] = []
    for (const operation of await this.list(accountId)) {
      if (!ids.includes(operation.entityId)) ids.push(operation.entityId)
    }
    return ids
  }

  async remove(accountId: string, opId: string): Promise<OutboxOperation | null> {
    const removed = await this.store.transact<OutboxOperation | null>(accountId, (records) => {
      const match = locateOperations(records.outbox).find(
        (entry) => entry.record.key === opId || entry.operation.opId === opId,
      )
      if (match === undefined) return { result: null, writes: [] }
      return {
        result: match.operation,
        writes: [
          { action: 'delete', collection: 'outbox', key: match.record.key },
        ],
      }
    })
    if (removed !== null) this.notify(accountId, 'remove')
    return removed
  }

  async update(
    accountId: string,
    opId: string,
    update: OutboxOperationUpdate,
  ): Promise<OutboxOperation | null> {
    const updated = await this.store.transact<OutboxOperation | null>(accountId, (records) => {
      const match = locateOperations(records.outbox).find(
        (entry) => entry.record.key === opId || entry.operation.opId === opId,
      )
      if (match === undefined) return { result: null, writes: [] }
      const patch = typeof update === 'function' ? update(match.operation) : update
      const next = applyPatch(match.operation, patch)
      return {
        result: next,
        writes: [
          { action: 'put', collection: 'outbox', key: match.record.key, value: next },
        ],
      }
    })
    if (updated !== null) this.notify(accountId, 'update')
    return updated
  }

  async updateBase(
    accountId: string,
    opId: string,
    base: Partial<OperationBase>,
  ): Promise<OutboxOperation | null> {
    const patch: OutboxOperationPatch = {}
    if ('baseVersion' in base) patch.baseVersion = base.baseVersion ?? null
    if ('baseSnapshotHash' in base) patch.baseSnapshotHash = base.baseSnapshotHash ?? null
    if ('baseState' in base) patch.baseState = base.baseState
    return this.update(accountId, opId, patch)
  }

  async listConflicts(accountId: string): Promise<OfflineConflict[]> {
    const records = await this.store.listRecords<unknown>(accountId, 'conflicts')
    const conflicts: OfflineConflict[] = []
    for (const record of records) {
      const conflict = asConflict(record.value)
      if (conflict !== null && conflict.accountId === accountId) conflicts.push(conflict)
    }
    return sortConflicts(conflicts)
  }

  async getConflict(
    accountId: string,
    conflictId: string,
  ): Promise<OfflineConflict | null> {
    const value = await this.store.getRecord<unknown>(accountId, 'conflicts', conflictId)
    const conflict = asConflict(value)
    return conflict !== null && conflict.accountId === accountId ? conflict : null
  }

  async moveToConflict(
    accountId: string,
    opId: string,
    info: ConflictInfo = {},
  ): Promise<OfflineConflict> {
    const conflict = await this.store.transact<OfflineConflict>(
      accountId,
      (records) => {
        const match = locateOperations(records.outbox).find(
          (entry) => entry.record.key === opId || entry.operation.opId === opId,
        )
        if (match === undefined) {
          const existingRecord = records.conflicts.find(
            (record) => record.key === opId,
          )
          const existing = asConflict(existingRecord?.value)
          if (existing !== null) return { result: existing, writes: [] }
          throw new Error(`No existe la operación ${opId} en el outbox de ${accountId}`)
        }
        const detectedAt = info.detectedAt ?? new Date(this.now()).toISOString()
        const next: OfflineConflict = {
          conflictId: match.operation.opId,
          accountId,
          operation: match.operation,
          reason: info.reason ?? 'server-conflict',
          serverState: info.serverState ?? null,
          serverVersion: info.serverVersion ?? null,
          serverSnapshotHash: info.serverSnapshotHash ?? null,
          detectedAt,
          message: info.message ?? null,
        }
        const writes: OfflineWrite[] = [
          { action: 'delete', collection: 'outbox', key: match.record.key },
          { action: 'put', collection: 'conflicts', key: next.conflictId, value: next },
        ]
        return { result: next, writes }
      },
    )
    this.notify(accountId, 'conflict')
    return conflict
  }

  async requeueConflict(
    accountId: string,
    conflictId: string,
    refreshedBase?: Partial<OperationBase>,
  ): Promise<OutboxOperation | null> {
    const requeued = await this.store.transact<OutboxOperation | null>(
      accountId,
      (records) => {
        const conflictRecord = records.conflicts.find(
          (record) => record.key === conflictId,
        )
        const conflict = asConflict(conflictRecord?.value)
        if (conflictRecord === undefined || conflict === null) {
          return { result: null, writes: [] }
        }
        const baseVersion = refreshedBase !== undefined && 'baseVersion' in refreshedBase
          ? refreshedBase.baseVersion ?? null
          : conflict.serverVersion
        const baseSnapshotHash = refreshedBase !== undefined && 'baseSnapshotHash' in refreshedBase
          ? refreshedBase.baseSnapshotHash ?? null
          : conflict.serverSnapshotHash
        const baseState = refreshedBase !== undefined && 'baseState' in refreshedBase
          ? refreshedBase.baseState
          : conflict.serverState
        const operation: OutboxOperation = {
          ...conflict.operation,
          accountId,
          baseVersion,
          baseSnapshotHash,
          baseState,
          retries: 0,
          status: 'pending',
          lastAttemptAt: null,
          nextAttemptAt: null,
          lastError: null,
        }
        const writes: OfflineWrite[] = [
          { action: 'delete', collection: 'conflicts', key: conflictRecord.key },
          { action: 'put', collection: 'outbox', key: operation.opId, value: operation },
        ]
        return { result: operation, writes }
      },
    )
    if (requeued !== null) this.notify(accountId, 'requeue-conflict')
    return requeued
  }

  async discardConflict(
    accountId: string,
    conflictId: string,
  ): Promise<OfflineConflict | null> {
    const discarded = await this.store.transact<OfflineConflict | null>(
      accountId,
      (records) => {
        const conflictRecord = records.conflicts.find(
          (record) => record.key === conflictId,
        )
        const conflict = asConflict(conflictRecord?.value)
        if (conflictRecord === undefined || conflict === null) {
          return { result: null, writes: [] }
        }
        return {
          result: conflict,
          writes: [
            { action: 'delete', collection: 'conflicts', key: conflictRecord.key },
          ],
        }
      },
    )
    if (discarded !== null) this.notify(accountId, 'discard-conflict')
    return discarded
  }

  async clearAccount(accountId: string): Promise<void> {
    await this.store.clearAccount(accountId)
    this.notify(accountId, 'clear')
  }
}

export function createOutboxStore(
  store: OfflineLocalStore,
  options: OutboxStoreOptions = {},
): OutboxStore {
  return new OutboxStore(store, options)
}
