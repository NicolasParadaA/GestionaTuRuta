import type { QueryClient } from '@tanstack/react-query'
import { queryClient as appQueryClient } from '../../../shared/lib/queryClient'
import type { ApiRequestOptions } from '../../../shared/api/http'
import { RequestError, classifyError, type ActionError } from '../../../shared/api/errors'
import {
  createBrowserSyncTriggerEnvironment,
  createSyncRunner,
  snapshotHashOf,
  type ConflictResolution,
  type OperationSuccessUpdate,
  type ServerSnapshotUpdate,
  type SyncCurrentSnapshot,
  type SyncExecutor,
  type SyncFetchCurrent,
  type SyncRunSummary,
  type SyncRunner,
  type SyncTransport,
  type SyncTriggerEnvironment,
} from '../../../shared/offline/syncRunner'
import type { ConnectionEnvironment, ConnectionMonitor } from '../../../shared/offline/connection'
import { createOfflineCore, getDefaultOfflineCore, type OfflineCore } from '../../../shared/offline/core'
import type { OutboxStore } from '../../../shared/offline/outbox'
import type {
  NewOutboxOperation,
  OfflineConflict,
  OutboxOperation,
  OutboxOperationKind,
} from '../../../shared/offline/types'
import {
  expenseConceptForSaveOf,
  type Expense,
} from '../domain/expense'
import type { TrashedTrip, Trip } from '../domain/trip'
import {
  listExpensesFromApi,
  replaceAllExpensesInApi,
  replaceForTripInApi,
} from './apiExpenseRepository'
import {
  createTripInApi,
  getTripFromApi,
  listTrashFromApi,
  listTripsFromApi,
  permanentlyDeleteTripInApi,
  restoreTripInApi,
  setFuelLoadCreditPaidInApi,
  setTripFinishedInApi,
  trashTripInApi,
  updateTripInApi,
} from './apiTripRepository'
import {
  queryKeys,
  storeAllExpensesInCache,
  storeTrashedTripInCache,
  storeTrashedTripRemovedFromCache,
  storeTripExpensesInCache,
  storeTripInCache,
  storeTripPermanentlyDeletedFromCache,
  storeTripRemovedFromCache,
  storeTripRestoredInCache,
  storeTripTrashedInCache,
} from './cache'
import {
  SectionPlanBuilder,
  findLocalTrip,
  normalizeExpenseForOffline,
  normalizeExpensesForOffline,
  normalizeTrashedTripForOffline,
  normalizeTripForOffline,
  offlineSnapshotKeys,
  planLocalOperation,
  readExpensesSnapshot,
  readTrashSnapshot,
  readTripsSnapshot,
  removeTripFromActive,
  stripTrashedTrip,
  upsertTrip,
  type LocalOperationPlan,
} from './offlineOperations'
import { OfflineActionError } from './actionErrors'

export type OfflineFletesServiceOptions = {
  core?: OfflineCore
  store?: OfflineCore['store']
  outbox?: OutboxStore
  connection?: ConnectionMonitor
  connectionEnvironment?: ConnectionEnvironment
  healthCheck?: () => Promise<boolean>
  accountId?: string | (() => string | null)
  fetchImpl?: typeof fetch
  transport?: SyncTransport
  executors?: Partial<Record<OutboxOperationKind, SyncExecutor>>
  fetchCurrent?: SyncFetchCurrent
  now?: () => number
  backoffMs?: (retries: number) => number
  environment?: SyncTriggerEnvironment
  queryClient?: QueryClient
  autoStart?: boolean
  onAuthExpired?: (context: { accountId: string; operation: OutboxOperation }) => void
  onConflict?: (conflict: OfflineConflict) => void
  onDataChange?: () => void
}

export type PendingEntityCounts = Record<string, number>

const asRecord = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}

const isTripLike = (value: unknown): value is Trip => {
  const record = asRecord(value)
  return (
    typeof record['id'] === 'string' &&
    typeof record['finished'] === 'boolean' &&
    Array.isArray(record['fuelLoads'])
  )
}

const isTrashedTripLike = (value: unknown): value is TrashedTrip => {
  const record = asRecord(value)
  return isTripLike(value) && typeof record['deletedAt'] === 'string'
}

const isExpenseArray = (value: unknown): value is Expense[] =>
  Array.isArray(value) &&
  value.every(
    (entry) =>
      typeof entry === 'object' &&
      entry !== null &&
      typeof (entry as Record<string, unknown>)['id'] === 'string',
  )

const isConnectivityFailure = (error: unknown): boolean => {
  if (error instanceof RequestError) {
    if (
      error.kind === 'offline' ||
      error.kind === 'network' ||
      error.kind === 'timeout'
    ) {
      return true
    }
    if (
      error.kind === 'http' &&
      error.status !== undefined &&
      (error.status >= 500 || error.status === 408)
    ) {
      return true
    }
    return false
  }
  const kind = classifyError(error)
  return kind === 'offline' || kind === 'network' || kind === 'timeout'
}

const snapshotOf = (state: unknown): SyncCurrentSnapshot => ({
  state,
  version: null,
  snapshotHash: snapshotHashOf(state),
})

function defaultExecutorsFor(
  fetchImpl: typeof fetch | undefined,
  now: () => number,
): Partial<Record<OutboxOperationKind, SyncExecutor>> {
  const apiOptionsOf = (request: { idempotencyKey: string }): ApiRequestOptions => {
    const options: ApiRequestOptions = { idempotencyKey: request.idempotencyKey }
    if (fetchImpl !== undefined) options.fetchImpl = fetchImpl
    return options
  }

  return {
    'trip.create': async (request) => {
      const payload = asRecord(request.operation.payload)
      const trip = normalizeTripForOffline(payload['trip'] as Trip)
      const saved = await createTripInApi(trip, apiOptionsOf(request))
      return { status: 200, body: saved, serverState: saved }
    },
    'trip.update': async (request) => {
      const payload = asRecord(request.operation.payload)
      const trip = normalizeTripForOffline(payload['trip'] as Trip)
      const saved = await updateTripInApi(trip, apiOptionsOf(request))
      return { status: 200, body: saved, serverState: saved }
    },
    'trip.finish': async (request) => {
      const saved = await setTripFinishedInApi(
        request.operation.entityId,
        true,
        apiOptionsOf(request),
      )
      return { status: 200, body: saved, serverState: saved }
    },
    'trip.reopen': async (request) => {
      const saved = await setTripFinishedInApi(
        request.operation.entityId,
        false,
        apiOptionsOf(request),
      )
      return { status: 200, body: saved, serverState: saved }
    },
    'trip-expenses.replace': async (request) => {
      const payload = asRecord(request.operation.payload)
      const expenses = Array.isArray(payload['expenses'])
        ? (payload['expenses'] as Expense[])
        : []
      await replaceForTripInApi(
        request.operation.entityId,
        expenses,
        apiOptionsOf(request),
      )
      return { status: 200, body: expenses, serverState: expenses }
    },
    'expense.replaceAll': async (request) => {
      const payload = asRecord(request.operation.payload)
      const changed = Array.isArray(payload['changed'])
        ? (payload['changed'] as Expense[])
        : []
      const removed = Array.isArray(payload['removed'])
        ? (payload['removed'] as unknown[]).filter(
            (id): id is string => typeof id === 'string',
          )
        : []
      const applied = await replaceAllExpensesInApi(
        changed,
        removed,
        apiOptionsOf(request),
      )
      return { status: 200, body: applied, serverState: applied }
    },
    'trip.trash': async (request) => {
      await trashTripInApi(request.operation.entityId, apiOptionsOf(request))
      return { status: 200, serverState: null }
    },
    'trip.restore': async (request) => {
      const restored = await restoreTripInApi(
        request.operation.entityId,
        apiOptionsOf(request),
      )
      return { status: 200, body: restored, serverState: restored }
    },
    'trip.purge': async (request) => {
      await permanentlyDeleteTripInApi(
        request.operation.entityId,
        apiOptionsOf(request),
      )
      return { status: 200, serverState: null }
    },
    'credit.paid': async (request) => {
      const payload = asRecord(request.operation.payload)
      const tripId =
        typeof payload['tripId'] === 'string'
          ? payload['tripId']
          : request.operation.entityId
      const loadId = typeof payload['loadId'] === 'string' ? payload['loadId'] : ''
      const paid = payload['paid'] === true
      const paidAtValue =
        typeof payload['paidAt'] === 'string' && payload['paidAt'] !== ''
          ? payload['paidAt']
          : paid
            ? new Date(now()).toISOString()
            : null
      const saved = await setFuelLoadCreditPaidInApi(
        tripId,
        loadId,
        paid,
        paidAtValue,
        apiOptionsOf(request),
      )
      return { status: 200, body: saved, serverState: saved }
    },
  }
}

export class OfflineFletesService {
  readonly core: OfflineCore
  readonly sync: SyncRunner
  private readonly fetchImpl: typeof fetch | undefined
  private readonly accountIdOption: string | (() => string | null) | undefined
  private readonly queryClient: QueryClient | undefined
  private readonly autoStart: boolean
  private readonly now: () => number
  private readonly onDataChange: (() => void) | undefined
  private readonly onAuthExpired:
    | ((context: { accountId: string; operation: OutboxOperation }) => void)
    | undefined
  private startPromise: Promise<SyncRunSummary> | null = null

  constructor(options: OfflineFletesServiceOptions = {}) {
    this.core =
      options.core ??
      createOfflineCore({
        ...(options.store !== undefined ? { store: options.store } : {}),
        ...(options.connection !== undefined
          ? { connection: options.connection }
          : {}),
        ...(options.connectionEnvironment !== undefined
          ? { connectionEnvironment: options.connectionEnvironment }
          : {}),
        ...(options.healthCheck !== undefined
          ? { healthCheck: options.healthCheck }
          : {}),
        ...(options.outbox !== undefined ? { outbox: options.outbox } : {}),
        ...(options.now !== undefined ? { now: options.now } : {}),
      })
    this.fetchImpl = options.fetchImpl
    this.accountIdOption = options.accountId
    this.queryClient = options.queryClient
    this.autoStart = options.autoStart === true
    this.now = options.now ?? (() => Date.now())
    this.onDataChange = options.onDataChange
    this.onAuthExpired = options.onAuthExpired

    const executors =
      options.transport !== undefined
        ? (options.executors ?? {})
        : {
            ...defaultExecutorsFor(options.fetchImpl, this.now),
            ...(options.executors ?? {}),
          }
    const fetchCurrent: SyncFetchCurrent = async (operation, context) => {
      if (options.fetchCurrent !== undefined) {
        return options.fetchCurrent(operation, context)
      }
      return this.fetchCurrentOperation(operation)
    }
    const environment =
      options.environment ??
      (options.autoStart === true ? createBrowserSyncTriggerEnvironment() : undefined)

    this.sync = createSyncRunner({
      accountId: () => this.resolveAccountId(),
      outbox: this.core.outbox,
      connection: this.core.connection,
      ...(options.transport !== undefined ? { transport: options.transport } : {}),
      executors,
      fetchCurrent,
      onOperationSuccess: (update) => this.handleOperationSuccess(update),
      onServerSnapshot: (update) => this.handleServerSnapshot(update),
      onAuthExpired: (context) => this.handleAuthExpired(context),
      ...(options.onConflict !== undefined ? { onConflict: options.onConflict } : {}),
      ...(options.now !== undefined ? { now: options.now } : {}),
      ...(options.backoffMs !== undefined ? { backoffMs: options.backoffMs } : {}),
      ...(environment !== undefined ? { environment } : {}),
    })
  }

  private resolveAccountId(): string | null {
    if (typeof this.accountIdOption === 'function') {
      const value = this.accountIdOption()
      return typeof value === 'string' && value.trim() !== '' ? value : null
    }
    if (typeof this.accountIdOption === 'string' && this.accountIdOption.trim() !== '') {
      return this.accountIdOption
    }
    return this.core.activeAccountId()
  }

  private apiOptions(): ApiRequestOptions {
    if (this.fetchImpl === undefined) return {}
    return { fetchImpl: this.fetchImpl }
  }

  private maybeAutoStart(): void {
    if (!this.autoStart || this.startPromise !== null) return
    void this.startSync().catch(() => undefined)
  }

  private isOfflineNow(): boolean {
    const status = this.core.connection.getSnapshot().status
    if (status !== 'online') return true
    return typeof navigator !== 'undefined' && navigator.onLine === false
  }

  async startSync(): Promise<SyncRunSummary> {
    if (this.startPromise === null) {
      this.startPromise = this.sync.start()
      return this.startPromise
    }
    await this.startPromise.catch(() => undefined)
    return this.sync.run({ manual: true })
  }

  stop(): void {
    this.sync.stop()
    this.core.connection.stop()
  }

  private async readSnapshot<T>(accountId: string, key: string): Promise<T | null> {
    const value = await this.core.store.readSection<T>(accountId, key)
    return value ?? null
  }

  private async readTripSnapshot(
    accountId: string,
    tripId: string,
  ): Promise<{ present: boolean; value: Trip | null }> {
    const detail = await this.core.store.readSection<{ trip: Trip | null }>(
      accountId,
      offlineSnapshotKeys.tripDetail(tripId),
    )
    if (detail !== null) {
      if (detail.trip !== null) {
        return { present: true, value: normalizeTripForOffline(detail.trip) }
      }
      const trips = await this.readSnapshot<Trip[]>(accountId, offlineSnapshotKeys.trips)
      const found = trips?.find((trip) => trip.id === tripId) ?? null
      return {
        present: true,
        value: found === null ? null : normalizeTripForOffline(found),
      }
    }
    const trips = await this.readSnapshot<Trip[]>(accountId, offlineSnapshotKeys.trips)
    if (trips !== undefined && trips !== null) {
      const found = trips.find((trip) => trip.id === tripId)
      if (found !== undefined) {
        return { present: true, value: normalizeTripForOffline(found) }
      }
    }
    return { present: false, value: null }
  }

  private async withSnapshotTransaction<T>(
    accountId: string,
    plan: (
      sections: Map<string, unknown>,
      builder: SectionPlanBuilder,
    ) => T,
  ): Promise<T> {
    return this.core.store.transact<T>(accountId, (records) => {
      const sections = new Map(records.sections.map((record) => [record.key, record.value]))
      const builder = new SectionPlanBuilder()
      const result = plan(sections, builder)
      return { result, writes: builder.writes() }
    })
  }

  private async persistRead<T>(
    accountId: string | null,
    key: string,
    value: T,
  ): Promise<void> {
    if (accountId === null) return
    try {
      await this.core.store.writeSection(accountId, key, value)
    } catch {
      // Un fallo de almacenamiento local no debe romper una lectura online exitosa.
    }
  }

  private async pendingCount(accountId: string | null): Promise<number> {
    if (accountId === null) return 0
    try {
      return await this.core.outbox.countPending(accountId)
    } catch {
      return 0
    }
  }

  private async readOfflineFirst<T>(
    readLocal: (accountId: string) => Promise<{ present: boolean; value: T }>,
    fetcher: () => Promise<T>,
    persist: (accountId: string, value: T) => Promise<void>,
  ): Promise<T> {
    this.maybeAutoStart()
    const accountId = this.resolveAccountId()
    if (accountId !== null) {
      const pending = await this.pendingCount(accountId)
      const status = this.core.connection.getSnapshot().status
      if (pending > 0 || status !== 'online' || this.isOfflineNow()) {
        try {
          const local = await readLocal(accountId)
          if (local.present) return local.value
        } catch {
          // Sin snapshot legible se intenta la lectura online para conservar el error real.
        }
      }
    }
    try {
      const value = await fetcher()
      if (accountId !== null) await persist(accountId, value)
      return value
    } catch (error) {
      if (accountId !== null && isConnectivityFailure(error)) {
        try {
          const local = await readLocal(accountId)
          if (local.present) return local.value
        } catch {
          // Se conserva el error original de la lectura.
        }
      }
      throw error
    }
  }

  async loadTrips(): Promise<Trip[]> {
    return this.readOfflineFirst<Trip[]>(
      async (accountId) => {
        const local = await this.readSnapshot<Trip[]>(
          accountId,
          offlineSnapshotKeys.trips,
        )
        return {
          present: local !== null,
          value: local === null ? [] : local.map(normalizeTripForOffline),
        }
      },
      () => listTripsFromApi(this.apiOptions()),
      async (accountId, trips) => {
        await this.persistRead(accountId, offlineSnapshotKeys.trips, trips)
      },
    )
  }

  async loadExpenses(): Promise<Expense[]> {
    return this.readOfflineFirst<Expense[]>(
      async (accountId) => {
        const local = await this.readSnapshot<Expense[]>(
          accountId,
          offlineSnapshotKeys.expenses,
        )
        return {
          present: local !== null,
          value: local === null ? [] : normalizeExpensesForOffline(local),
        }
      },
      () => listExpensesFromApi(this.apiOptions()),
      async (accountId, expenses) => {
        await this.persistRead(accountId, offlineSnapshotKeys.expenses, expenses)
      },
    )
  }

  async loadTrash(): Promise<TrashedTrip[]> {
    return this.readOfflineFirst<TrashedTrip[]>(
      async (accountId) => {
        const local = await this.readSnapshot<TrashedTrip[]>(
          accountId,
          offlineSnapshotKeys.trash,
        )
        return {
          present: local !== null,
          value:
            local === null ? [] : local.map(normalizeTrashedTripForOffline),
        }
      },
      () => listTrashFromApi(this.apiOptions()),
      async (accountId, trash) => {
        await this.persistRead(accountId, offlineSnapshotKeys.trash, trash)
      },
    )
  }

  async loadTrip(tripId: string): Promise<Trip | null> {
    return this.readOfflineFirst<Trip | null>(
      (accountId) => this.readTripSnapshot(accountId, tripId),
      () => getTripFromApi(tripId, this.apiOptions()),
      async (accountId, trip) => {
        await this.persistRead(
          accountId,
          offlineSnapshotKeys.tripDetail(tripId),
          { trip },
        )
      },
    )
  }

  private async enqueueOperation(
    accountId: string,
    input: NewOutboxOperation,
  ): Promise<OutboxOperation> {
    return this.core.outbox.enqueue(accountId, input)
  }

  private async triggerSyncAfterEnqueue(): Promise<void> {
    try {
      await this.sync.refreshPendingCount()
    } catch {
      // El contador se refresca también al iniciar la próxima corrida.
    }
    void this.sync.run({ manual: true }).catch(() => undefined)
  }

  private async applyLocalAndEnqueue(
    accountId: string,
    kind: OutboxOperationKind,
    entityId: string,
    payload: unknown,
  ): Promise<LocalOperationPlan> {
    const plan = await this.core.store.transact<LocalOperationPlan>(
      accountId,
      (records) => {
        const sections = new Map(
          records.sections.map((record) => [record.key, record.value]),
        )
        const localPlan = planLocalOperation({
          kind,
          entityId,
          payload,
          sections,
          now: this.now(),
        })
        return { result: localPlan, writes: localPlan.writes }
      },
    )
    await this.updateCacheFromLocalPlan(kind, entityId, plan)
    await this.enqueueOperation(accountId, {
      kind,
      entityId,
      payload: plan.payload,
      baseVersion: null,
      baseSnapshotHash: snapshotHashOf(plan.baseState),
      baseState: plan.baseState,
      expectedAfterHash: snapshotHashOf(plan.expectedAfterState),
      expectedAfterState: plan.expectedAfterState,
    })
    this.onDataChange?.()
    await this.triggerSyncAfterEnqueue()
    return plan
  }

  private async executeMutation<T>(input: {
    kind: OutboxOperationKind
    entityId: string
    payload: unknown
    apiCall: (options: ApiRequestOptions) => Promise<T>
  }): Promise<T> {
    this.maybeAutoStart()
    const accountId = this.resolveAccountId()
    const pending = await this.pendingCount(accountId)
    if (accountId !== null && (pending > 0 || this.isOfflineNow())) {
      const plan = await this.applyLocalAndEnqueue(
        accountId,
        input.kind,
        input.entityId,
        input.payload,
      )
      return plan.result as T
    }
    try {
      const result = await input.apiCall(this.apiOptions())
      if (accountId !== null) {
        await this.applyOperationSuccessSnapshots(
          accountId,
          input.kind,
          input.entityId,
          input.payload,
          result,
          undefined,
        )
        this.onDataChange?.()
      }
      return result
    } catch (error) {
      if (accountId !== null && isConnectivityFailure(error)) {
        const plan = await this.applyLocalAndEnqueue(
          accountId,
          input.kind,
          input.entityId,
          input.payload,
        )
        return plan.result as T
      }
      throw error
    }
  }

  async createTrip(trip: Trip): Promise<Trip> {
    const normalized = normalizeTripForOffline(trip)
    return this.executeMutation<Trip>({
      kind: 'trip.create',
      entityId: normalized.id,
      payload: { trip: normalized },
      apiCall: (options) => createTripInApi(normalized, options),
    })
  }

  async updateTrip(trip: Trip): Promise<Trip> {
    const normalized = normalizeTripForOffline(trip)
    return this.executeMutation<Trip>({
      kind: 'trip.update',
      entityId: normalized.id,
      payload: { trip: normalized },
      apiCall: (options) => updateTripInApi(normalized, options),
    })
  }

  async replaceTripExpenses(
    tripId: string,
    expenses: readonly Expense[],
  ): Promise<void> {
    const normalized = expenses.map((expense) =>
      normalizeExpenseForOffline(expense, tripId),
    )
    await this.executeMutation<unknown>({
      kind: 'trip-expenses.replace',
      entityId: tripId,
      payload: { expenses: normalized },
      apiCall: (options) => replaceForTripInApi(tripId, normalized, options),
    })
  }

  async setTripFinished(tripId: string, finished: boolean): Promise<Trip> {
    return this.executeMutation<Trip>({
      kind: finished ? 'trip.finish' : 'trip.reopen',
      entityId: tripId,
      payload: { finished },
      apiCall: (options) => setTripFinishedInApi(tripId, finished, options),
    })
  }

  async replaceAllExpenses(
    changed: readonly Expense[],
    removed: readonly string[],
  ): Promise<Expense[]> {
    const normalizedChanged = changed.map((expense) =>
      normalizeExpenseForOffline(expense),
    )
    const normalizedRemoved = [...removed]
    return this.executeMutation<Expense[]>({
      kind: 'expense.replaceAll',
      entityId: 'expenses',
      payload: { changed: normalizedChanged, removed: normalizedRemoved },
      apiCall: (options) =>
        replaceAllExpensesInApi(normalizedChanged, normalizedRemoved, options),
    })
  }

  async trashTrip(tripId: string): Promise<void> {
    await this.executeMutation<void>({
      kind: 'trip.trash',
      entityId: tripId,
      payload: { deletedAt: new Date(this.now()).toISOString() },
      apiCall: async (options) => {
        await trashTripInApi(tripId, options)
      },
    })
  }

  async restoreTrip(trashed: TrashedTrip): Promise<Trip> {
    const normalizedTrashed: TrashedTrip = {
      ...trashed,
      expenses: trashed.expenses.map((expense) => ({
        ...expense,
        tripId: trashed.id,
        concept: expenseConceptForSaveOf(expense),
      })),
    }
    return this.executeMutation<Trip>({
      kind: 'trip.restore',
      entityId: trashed.id,
      payload: { trashed: normalizedTrashed },
      apiCall: (options) => restoreTripInApi(trashed.id, options),
    })
  }

  async permanentlyDeleteTrip(tripId: string): Promise<void> {
    await this.executeMutation<void>({
      kind: 'trip.purge',
      entityId: tripId,
      payload: {},
      apiCall: async (options) => {
        await permanentlyDeleteTripInApi(tripId, options)
      },
    })
  }

  async setCreditPaid(
    tripId: string,
    loadId: string,
    paid: boolean,
    paidAt?: string | null,
  ): Promise<Trip> {
    const normalizedPaidAt =
      paidAt !== undefined
        ? paidAt
        : paid
          ? new Date(this.now()).toISOString()
          : null
    return this.executeMutation<Trip>({
      kind: 'credit.paid',
      entityId: tripId,
      payload: { tripId, loadId, paid, paidAt: normalizedPaidAt },
      apiCall: (options) =>
        setFuelLoadCreditPaidInApi(
          tripId,
          loadId,
          paid,
          paidAt === undefined ? (paid ? normalizedPaidAt : null) : paidAt,
          options,
        ),
    })
  }

  private async updateCacheFromLocalPlan(
    kind: OutboxOperationKind,
    entityId: string,
    plan: LocalOperationPlan,
  ): Promise<void> {
    const client = this.queryClient
    if (client === undefined) return
    switch (kind) {
      case 'trip.create':
      case 'trip.update':
      case 'trip.finish':
      case 'trip.reopen':
      case 'credit.paid':
        if (isTripLike(plan.result)) await storeTripInCache(client, plan.result)
        break
      case 'trip-expenses.replace':
        await storeTripExpensesInCache(
          client,
          entityId,
          Array.isArray(plan.result) ? (plan.result as Expense[]) : [],
        )
        break
      case 'expense.replaceAll':
        if (isExpenseArray(plan.result)) {
          await storeAllExpensesInCache(client, plan.result)
        }
        break
      case 'trip.trash':
        await storeTripTrashedInCache(client, entityId)
        if (plan.trashed !== undefined) {
          storeTrashedTripInCache(client, plan.trashed)
        }
        break
      case 'trip.restore':
        if (isTripLike(plan.result) && plan.trashed !== undefined) {
          await storeTripRestoredInCache(client, plan.result, plan.trashed)
        } else if (isTripLike(plan.result)) {
          await storeTripInCache(client, plan.result)
          storeTrashedTripRemovedFromCache(client, entityId)
        }
        break
      case 'trip.purge':
        await storeTripPermanentlyDeletedFromCache(client, entityId)
        storeTripRemovedFromCache(client, entityId)
        break
    }
  }

  private async applyOperationSuccessSnapshots(
    accountId: string,
    kind: OutboxOperationKind,
    entityId: string,
    payload: unknown,
    result: unknown,
    serverState: unknown,
  ): Promise<void> {
    const data = asRecord(payload)
    const client = this.queryClient
    const tripFromServer = isTripLike(serverState)
      ? serverState
      : isTripLike(result)
        ? result
        : null

    switch (kind) {
      case 'trip.create':
      case 'trip.update':
      case 'trip.finish':
      case 'trip.reopen':
      case 'credit.paid': {
        if (tripFromServer === null) break
        await this.withSnapshotTransaction(accountId, (sections, builder) => {
          upsertTrip(builder, sections, tripFromServer)
        })
        if (client !== undefined) await storeTripInCache(client, tripFromServer)
        break
      }
      case 'trip-expenses.replace': {
        const expenses = Array.isArray(serverState)
          ? (serverState as Expense[])
          : Array.isArray(result)
            ? (result as Expense[])
            : Array.isArray(data['expenses'])
              ? (data['expenses'] as Expense[])
              : []
        await this.withSnapshotTransaction(accountId, (sections, builder) => {
          const current = readExpensesSnapshot(sections) ?? []
          const next = [
            ...current.filter((expense) => expense.tripId !== entityId),
            ...expenses.map((expense) => ({
              ...expense,
              tripId: entityId,
              concept: expenseConceptForSaveOf(expense),
            })),
          ]
          builder.put(offlineSnapshotKeys.expenses, next)
        })
        if (client !== undefined) {
          await storeTripExpensesInCache(client, entityId, expenses)
        }
        break
      }
      case 'expense.replaceAll': {
        if (!isExpenseArray(serverState) && !isExpenseArray(result)) break
        const applied = isExpenseArray(serverState) ? serverState : (result as Expense[])
        await this.withSnapshotTransaction(accountId, (_sections, builder) => {
          builder.put(offlineSnapshotKeys.expenses, applied)
        })
        if (client !== undefined) await storeAllExpensesInCache(client, applied)
        break
      }
      case 'trip.trash': {
        let trashed: TrashedTrip | null = isTrashedTripLike(data['trashed'])
          ? (data['trashed'] as TrashedTrip)
          : null
        await this.withSnapshotTransaction(accountId, (sections, builder) => {
          const currentExpenses = readExpensesSnapshot(sections) ?? []
          const active = findLocalTrip(sections, entityId)
          if (trashed === null) {
            const existingTrash = readTrashSnapshot(sections)?.find(
              (trip) => trip.id === entityId,
            )
            if (existingTrash !== undefined) {
              trashed = existingTrash
            } else if (active !== null) {
              trashed = {
                ...active,
                deletedAt:
                  typeof data['deletedAt'] === 'string'
                    ? data['deletedAt']
                    : new Date(this.now()).toISOString(),
                expenses: currentExpenses.filter(
                  (expense) => expense.tripId === entityId,
                ),
              }
            }
          }
          if (trashed !== null) {
            const currentTrash = readTrashSnapshot(sections) ?? []
            builder.put(offlineSnapshotKeys.trash, [
              trashed,
              ...currentTrash.filter((trip) => trip.id !== entityId),
            ])
          }
          if (readTripsSnapshot(sections) !== undefined) {
            removeTripFromActive(builder, sections, entityId)
          } else {
            builder.delete(offlineSnapshotKeys.tripDetail(entityId))
          }
          if (readExpensesSnapshot(sections) !== undefined) {
            builder.put(
              offlineSnapshotKeys.expenses,
              currentExpenses.filter((expense) => expense.tripId !== entityId),
            )
          }
        })
        if (client !== undefined) {
          await storeTripTrashedInCache(client, entityId)
          if (trashed !== null) {
            storeTrashedTripInCache(client, trashed)
          } else {
            client.removeQueries({ queryKey: queryKeys.trash, exact: true })
          }
        }
        break
      }
      case 'trip.restore': {
        if (tripFromServer === null) break
        const trashed = isTrashedTripLike(data['trashed'])
          ? (data['trashed'] as TrashedTrip)
          : null
        await this.withSnapshotTransaction(accountId, (sections, builder) => {
          const existingTrashed = trashed ?? null
          if (existingTrashed !== null) {
            const parts = stripTrashedTrip(existingTrashed)
            const currentExpenses = readExpensesSnapshot(sections) ?? []
            const currentIds = new Set(currentExpenses.map((expense) => expense.id))
            const additions = parts.expenses.filter(
              (expense) => !currentIds.has(expense.id),
            )
            if (readExpensesSnapshot(sections) !== undefined) {
              builder.put(offlineSnapshotKeys.expenses, [
                ...currentExpenses,
                ...additions,
              ])
            }
          }
          const currentTrash = readTrashSnapshot(sections)
          if (currentTrash !== undefined) {
            builder.put(
              offlineSnapshotKeys.trash,
              currentTrash.filter((trip) => trip.id !== entityId),
            )
          }
          upsertTrip(builder, sections, tripFromServer)
        })
        if (client !== undefined) {
          if (trashed !== null) {
            await storeTripRestoredInCache(client, tripFromServer, trashed)
          } else {
            await storeTripInCache(client, tripFromServer)
            storeTrashedTripRemovedFromCache(client, entityId)
          }
        }
        break
      }
      case 'trip.purge': {
        await this.withSnapshotTransaction(accountId, (sections, builder) => {
          if (readTrashSnapshot(sections) !== undefined) {
            builder.put(
              offlineSnapshotKeys.trash,
              (readTrashSnapshot(sections) ?? []).filter(
                (trip) => trip.id !== entityId,
              ),
            )
          }
          if (readTripsSnapshot(sections) !== undefined) {
            removeTripFromActive(builder, sections, entityId)
          } else {
            builder.delete(offlineSnapshotKeys.tripDetail(entityId))
          }
          if (readExpensesSnapshot(sections) !== undefined) {
            builder.put(
              offlineSnapshotKeys.expenses,
              (readExpensesSnapshot(sections) ?? []).filter(
                (expense) => expense.tripId !== entityId,
              ),
            )
          }
        })
        if (client !== undefined) {
          await storeTripPermanentlyDeletedFromCache(client, entityId)
          storeTripRemovedFromCache(client, entityId)
        }
        break
      }
    }
  }

  private async handleOperationSuccess(update: OperationSuccessUpdate): Promise<void> {
    await this.applyOperationSuccessSnapshots(
      update.accountId,
      update.operation.kind,
      update.operation.entityId,
      update.operation.payload,
      update.result,
      update.serverState,
    )
    this.onDataChange?.()
  }

  private async handleServerSnapshot(update: ServerSnapshotUpdate): Promise<void> {
    const operation = update.operation
    if (operation === null) return
    const accountId = update.accountId
    const entityId = operation.entityId
    const data = asRecord(operation.payload)
    const serverState = update.serverState
    const client = this.queryClient

    switch (operation.kind) {
      case 'trip.create':
      case 'trip.update':
      case 'trip.finish':
      case 'trip.reopen':
      case 'credit.paid': {
        if (isTripLike(serverState)) {
          await this.withSnapshotTransaction(accountId, (sections, builder) => {
            upsertTrip(builder, sections, serverState)
          })
          if (client !== undefined) await storeTripInCache(client, serverState)
        } else {
          await this.withSnapshotTransaction(accountId, (sections, builder) => {
            removeTripFromActive(builder, sections, entityId)
          })
          if (client !== undefined) storeTripRemovedFromCache(client, entityId)
        }
        break
      }
      case 'trip-expenses.replace': {
        if (!isExpenseArray(serverState)) break
        await this.withSnapshotTransaction(accountId, (sections, builder) => {
          const current = readExpensesSnapshot(sections) ?? []
          const next = [
            ...current.filter((expense) => expense.tripId !== entityId),
            ...serverState.map((expense) => ({
              ...expense,
              tripId: entityId,
            })),
          ]
          builder.put(offlineSnapshotKeys.expenses, next)
        })
        if (client !== undefined) {
          await storeTripExpensesInCache(client, entityId, serverState)
        }
        break
      }
      case 'expense.replaceAll': {
        if (!isExpenseArray(serverState)) break
        await this.withSnapshotTransaction(accountId, (_sections, builder) => {
          builder.put(offlineSnapshotKeys.expenses, serverState)
        })
        if (client !== undefined) {
          await storeAllExpensesInCache(client, serverState)
        }
        break
      }
      case 'trip.restore': {
        const trashed = isTrashedTripLike(data['trashed'])
          ? (data['trashed'] as TrashedTrip)
          : null
        if (isTripLike(serverState)) {
          await this.withSnapshotTransaction(accountId, (sections, builder) => {
            if (trashed !== null) {
              const parts = stripTrashedTrip(trashed)
              if (readExpensesSnapshot(sections) !== undefined) {
                const currentExpenses = readExpensesSnapshot(sections) ?? []
                const currentIds = new Set(
                  currentExpenses.map((expense) => expense.id),
                )
                builder.put(offlineSnapshotKeys.expenses, [
                  ...currentExpenses,
                  ...parts.expenses.filter(
                    (expense) => !currentIds.has(expense.id),
                  ),
                ])
              }
            }
            if (readTrashSnapshot(sections) !== undefined) {
              builder.put(
                offlineSnapshotKeys.trash,
                (readTrashSnapshot(sections) ?? []).filter(
                  (trip) => trip.id !== entityId,
                ),
              )
            }
            upsertTrip(builder, sections, serverState)
          })
          if (client !== undefined) {
            if (trashed !== null) {
              await storeTripRestoredInCache(client, serverState, trashed)
            } else {
              await storeTripInCache(client, serverState)
              storeTrashedTripRemovedFromCache(client, entityId)
            }
          }
        } else {
          await this.withSnapshotTransaction(accountId, (sections, builder) => {
            removeTripFromActive(builder, sections, entityId)
            if (readExpensesSnapshot(sections) !== undefined) {
              builder.put(
                offlineSnapshotKeys.expenses,
                (readExpensesSnapshot(sections) ?? []).filter(
                  (expense) => expense.tripId !== entityId,
                ),
              )
            }
            if (trashed !== null) {
              const currentTrash = readTrashSnapshot(sections) ?? []
              builder.put(offlineSnapshotKeys.trash, [
                trashed,
                ...currentTrash.filter((trip) => trip.id !== entityId),
              ])
            }
          })
          if (client !== undefined) {
            storeTripRemovedFromCache(client, entityId)
            if (trashed !== null) storeTrashedTripInCache(client, trashed)
          }
        }
        break
      }
      case 'trip.trash': {
        const trashed = isTrashedTripLike(data['trashed'])
          ? (data['trashed'] as TrashedTrip)
          : null
        if (isTripLike(serverState)) {
          await this.withSnapshotTransaction(accountId, (sections, builder) => {
            if (trashed !== null) {
              const parts = stripTrashedTrip(trashed)
              if (readExpensesSnapshot(sections) !== undefined) {
                const currentExpenses = readExpensesSnapshot(sections) ?? []
                const currentIds = new Set(
                  currentExpenses.map((expense) => expense.id),
                )
                builder.put(offlineSnapshotKeys.expenses, [
                  ...currentExpenses,
                  ...parts.expenses.filter(
                    (expense) => !currentIds.has(expense.id),
                  ),
                ])
              }
            }
            if (readTrashSnapshot(sections) !== undefined) {
              builder.put(
                offlineSnapshotKeys.trash,
                (readTrashSnapshot(sections) ?? []).filter(
                  (trip) => trip.id !== entityId,
                ),
              )
            }
            upsertTrip(builder, sections, serverState)
          })
          if (client !== undefined) {
            if (trashed !== null) {
              await storeTripRestoredInCache(client, serverState, trashed)
            } else {
              await storeTripInCache(client, serverState)
              storeTrashedTripRemovedFromCache(client, entityId)
            }
          }
        } else {
          await this.withSnapshotTransaction(accountId, (sections, builder) => {
            if (readTripsSnapshot(sections) !== undefined) {
              removeTripFromActive(builder, sections, entityId)
            }
            if (readExpensesSnapshot(sections) !== undefined) {
              builder.put(
                offlineSnapshotKeys.expenses,
                (readExpensesSnapshot(sections) ?? []).filter(
                  (expense) => expense.tripId !== entityId,
                ),
              )
            }
            if (trashed !== null) {
              const currentTrash = readTrashSnapshot(sections) ?? []
              builder.put(offlineSnapshotKeys.trash, [
                trashed,
                ...currentTrash.filter((trip) => trip.id !== entityId),
              ])
            }
          })
          if (client !== undefined) {
            storeTripRemovedFromCache(client, entityId)
            if (trashed !== null) storeTrashedTripInCache(client, trashed)
          }
        }
        break
      }
      case 'trip.purge': {
        if (isTrashedTripLike(serverState)) {
          await this.withSnapshotTransaction(accountId, (sections, builder) => {
            const currentTrash = readTrashSnapshot(sections) ?? []
            builder.put(offlineSnapshotKeys.trash, [
              serverState,
              ...currentTrash.filter((trip) => trip.id !== entityId),
            ])
            if (readTripsSnapshot(sections) !== undefined) {
              removeTripFromActive(builder, sections, entityId)
            }
            if (readExpensesSnapshot(sections) !== undefined) {
              builder.put(
                offlineSnapshotKeys.expenses,
                (readExpensesSnapshot(sections) ?? []).filter(
                  (expense) => expense.tripId !== entityId,
                ),
              )
            }
          })
          if (client !== undefined) storeTrashedTripInCache(client, serverState)
        } else {
          await this.withSnapshotTransaction(accountId, (sections, builder) => {
            if (readTrashSnapshot(sections) !== undefined) {
              builder.put(
                offlineSnapshotKeys.trash,
                (readTrashSnapshot(sections) ?? []).filter(
                  (trip) => trip.id !== entityId,
                ),
              )
            }
            if (readTripsSnapshot(sections) !== undefined) {
              removeTripFromActive(builder, sections, entityId)
            }
            if (readExpensesSnapshot(sections) !== undefined) {
              builder.put(
                offlineSnapshotKeys.expenses,
                (readExpensesSnapshot(sections) ?? []).filter(
                  (expense) => expense.tripId !== entityId,
                ),
              )
            }
          })
          if (client !== undefined) {
            await storeTripPermanentlyDeletedFromCache(client, entityId)
            storeTripRemovedFromCache(client, entityId)
          }
        }
        break
      }
    }
    this.onDataChange?.()
  }

  private async handleAuthExpired(context: {
    accountId: string
    operation: OutboxOperation
  }): Promise<void> {
    try {
      await this.core.deleteSessionOnly(context.accountId)
    } catch {
      // Conservar outbox y snapshots es más importante que el borrado de la sesión.
    }
    this.core.markSessionExpired(context.accountId)
    this.onAuthExpired?.(context)
  }

  private async fetchCurrentOperation(
    operation: OutboxOperation,
  ): Promise<SyncCurrentSnapshot> {
    const options = this.apiOptions()
    switch (operation.kind) {
      case 'trip.create':
      case 'trip.update':
      case 'trip.finish':
      case 'trip.reopen':
      case 'credit.paid':
      case 'trip.trash':
      case 'trip.restore': {
        const trip = await getTripFromApi(operation.entityId, options)
        return snapshotOf(trip)
      }
      case 'trip.purge': {
        const trash = await listTrashFromApi(options)
        const found = trash.find((trip) => trip.id === operation.entityId) ?? null
        return snapshotOf(found)
      }
      case 'trip-expenses.replace': {
        const expenses = await listExpensesFromApi(options)
        return snapshotOf(
          expenses.filter((expense) => expense.tripId === operation.entityId),
        )
      }
      case 'expense.replaceAll': {
        const expenses = await listExpensesFromApi(options)
        return snapshotOf(expenses)
      }
    }
  }

  async runSyncNow(): Promise<SyncRunSummary> {
    this.maybeAutoStart()
    return this.sync.run({ manual: true })
  }

  async resolveConflict(
    conflictId: string,
    action: 'retry' | 'discard-local' | 'reload-server',
  ): Promise<SyncRunSummary> {
    const resolution: ConflictResolution =
      action === 'retry'
        ? { action: 'retry' }
        : action === 'discard-local'
          ? { action: 'discard-local' }
          : { action: 'reload-server' }
    this.maybeAutoStart()
    return this.sync.resolveConflict(conflictId, resolution)
  }

  async listPendingOutbox(accountId?: string): Promise<OutboxOperation[]> {
    const target = accountId ?? this.resolveAccountId()
    if (target === null) return []
    return this.core.outbox.list(target)
  }

  async pendingCountForActive(accountId?: string): Promise<number> {
    const target = accountId ?? this.resolveAccountId()
    if (target === null) return 0
    return this.core.outbox.countPending(target)
  }

  async listConflicts(accountId?: string): Promise<OfflineConflict[]> {
    const target = accountId ?? this.resolveAccountId()
    if (target === null) return []
    return this.core.outbox.listConflicts(target)
  }

  subscribeOutbox(listener: (accountId: string, change: string) => void): () => void {
    return this.core.outbox.subscribe((accountId, change) => {
      listener(accountId, change)
    })
  }
}

export function createOfflineFletesService(
  options: OfflineFletesServiceOptions = {},
): OfflineFletesService {
  return new OfflineFletesService(options)
}

let defaultService: OfflineFletesService | null = null
let defaultAutoStart = true

export function getDefaultOfflineFletesService(): OfflineFletesService {
  if (defaultService === null) {
    const core = getDefaultOfflineCore()
    // La caché compartida de la app solo se importa aquí para evitar ciclos.
    defaultService = new OfflineFletesService({
      core,
      autoStart: defaultAutoStart,
      queryClient: appQueryClient,
    })
  }
  return defaultService
}

/** Permite inyectar un servicio en pruebas de hooks/UI (y restablecer el original). */
export function setDefaultOfflineFletesServiceForTests(
  service: OfflineFletesService | null,
): void {
  defaultService = service
}

export function setDefaultOfflineFletesAutoStartForTests(enabled: boolean): void {
  defaultAutoStart = enabled
}

export function buildPendingOperationKeys(operation: OutboxOperation): string[] {
  const keys = new Set<string>()
  const data = asRecord(operation.payload)
  const tripKey = (id: string): string => `trip:${id}`
  const expenseKey = (id: string): string => `expense:${id}`
  const creditKey = (tripId: string, loadId: string): string =>
    `credit:${tripId}:${loadId}`

  switch (operation.kind) {
    case 'trip.create':
    case 'trip.update':
    case 'trip.finish':
    case 'trip.reopen':
    case 'trip.trash':
    case 'trip.restore':
    case 'trip.purge':
      keys.add(tripKey(operation.entityId))
      break
    case 'credit.paid': {
      const tripId =
        typeof data['tripId'] === 'string' ? data['tripId'] : operation.entityId
      const loadId = typeof data['loadId'] === 'string' ? data['loadId'] : ''
      keys.add(tripKey(tripId))
      if (loadId !== '') keys.add(creditKey(tripId, loadId))
      break
    }
    case 'trip-expenses.replace': {
      keys.add(tripKey(operation.entityId))
      if (Array.isArray(data['expenses'])) {
        for (const expense of data['expenses'] as unknown[]) {
          const id = asRecord(expense)['id']
          if (typeof id === 'string') keys.add(expenseKey(id))
        }
      }
      break
    }
    case 'expense.replaceAll': {
      if (Array.isArray(data['tripIds'])) {
        for (const tripId of data['tripIds'] as unknown[]) {
          if (typeof tripId === 'string') keys.add(tripKey(tripId))
        }
      }
      if (Array.isArray(data['changed'])) {
        for (const expense of data['changed'] as unknown[]) {
          const record = asRecord(expense)
          const id = record['id']
          const tripId = record['tripId']
          if (typeof id === 'string') keys.add(expenseKey(id))
          if (typeof tripId === 'string') keys.add(tripKey(tripId))
        }
      }
      if (Array.isArray(data['removed'])) {
        for (const id of data['removed'] as unknown[]) {
          if (typeof id === 'string') keys.add(expenseKey(id))
        }
      }
      break
    }
  }
  return [...keys]
}

export function pendingCountsByEntityOf(
  operations: readonly OutboxOperation[],
): PendingEntityCounts {
  const counts: PendingEntityCounts = {}
  for (const operation of operations) {
    for (const key of buildPendingOperationKeys(operation)) {
      counts[key] = (counts[key] ?? 0) + 1
    }
  }
  return counts
}

export const tripPendingKey = (tripId: string): string => `trip:${tripId}`
export const expensePendingKey = (expenseId: string): string => `expense:${expenseId}`
export const creditPendingKey = (tripId: string, loadId: string): string =>
  `credit:${tripId}:${loadId}`

export {
  OfflineActionError,
  RequestError,
  queryKeys,
}
export type { ActionError }
