import { deepStrictEqual, ok, rejects, strictEqual } from 'node:assert'
import { test } from 'node:test'
import { QueryClient } from '@tanstack/react-query'
import { RequestError } from '../../src/shared/api/errors'
import {
  createInMemoryOfflineStore,
  createOfflineCore,
  snapshotHashOf,
} from '../../src/shared/offline'
import {
  createOfflineFletesService,
  OfflineActionError,
  type OfflineFletesServiceOptions,
  pendingCountsByEntityOf,
  queryKeys,
  tripPendingKey,
  creditPendingKey,
  expensePendingKey,
} from '../../src/features/fletes/data/offlineService'
import { offlineSnapshotKeys } from '../../src/features/fletes/data/offlineOperations'
import type { Expense } from '../../src/features/fletes/domain/expense'
import type { TrashedTrip, Trip } from '../../src/features/fletes/domain/trip'
import { newExpense } from '../../src/features/fletes/ui/formDrafts'
import {
  sampleAdvance,
  sampleExpense,
  sampleFuelLoad,
  sampleTrip,
} from './fixtures'
import {
  authUser,
  createFakeApi,
  createFakeEnvironment,
  tick,
  type FakeApi,
  type FakeEnvironment,
} from './offlineIntegrationHarness'

const FIXED_NOW = Date.parse('2026-12-10T12:00:00.000Z')

type SetupState = {
  env: FakeEnvironment
  core: ReturnType<typeof createOfflineCore>
  store: ReturnType<typeof createInMemoryOfflineStore>
  api: FakeApi
  service: ReturnType<typeof createOfflineFletesService>
  queryClient: QueryClient
  advanceNow(ms: number): void
  goOffline(): void
  goOnline(): void
}

type SetupOptions = {
  trips?: Trip[]
  expenses?: Expense[]
  trash?: TrashedTrip[]
  fetchFactory?: (api: FakeApi) => typeof fetch
  withQueryClient?: boolean
  serviceOptions?: Partial<OfflineFletesServiceOptions>
}

async function setupFletes(options: SetupOptions = {}): Promise<SetupState> {
  const env = createFakeEnvironment(true)
  const store = createInMemoryOfflineStore()
  let now = FIXED_NOW
  const core = createOfflineCore({
    store,
    connectionEnvironment: env,
    now: () => now,
  })
  core.connection.start()
  await core.saveSession(authUser())
  const api = createFakeApi({
    ...(options.trips !== undefined ? { trips: options.trips } : {}),
    ...(options.expenses !== undefined ? { expenses: options.expenses } : {}),
    ...(options.trash !== undefined ? { trash: options.trash } : {}),
  })
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const fetchImpl =
    options.fetchFactory !== undefined ? options.fetchFactory(api) : api.fetchImpl
  const service = createOfflineFletesService({
    core,
    fetchImpl,
    ...(options.withQueryClient === true ? { queryClient } : {}),
    autoStart: false,
    now: () => now,
    ...(options.serviceOptions ?? {}),
  })
  return {
    env,
    core,
    store,
    api,
    service,
    queryClient,
    advanceNow: (ms) => {
      now += ms
    },
    goOffline: () => {
      env.setOnline(false)
      env.emitOffline()
    },
    goOnline: () => {
      env.setOnline(true)
      env.emitOnline()
      core.connection.reportResponse({ status: 200 })
    },
  }
}

function expectOfflineActionError(
  error: unknown,
  kind: 'invalid' | 'locked',
): true {
  ok(error instanceof OfflineActionError)
  strictEqual(error.actionError.kind, kind)
  return true
}

function readPath(input: RequestInfo | URL): string {
  const url =
    typeof input === 'string'
      ? input
      : input instanceof URL
        ? input.href
        : input.url
  return new URL(url, 'https://app.test').pathname
}

test('lecturas offline-first persisten snapshots y arrancan en frío sin red', async () => {
  const trip = sampleTrip({ id: 'flete-1', notes: 'servidor' })
  const expense = sampleExpense({ id: 'gasto-1', tripId: 'flete-1' })
  const trashed: TrashedTrip = {
    ...sampleTrip({ id: 'flete-basura' }),
    deletedAt: '2026-05-01T00:00:00.000Z',
    expenses: [],
  }
  const setup = await setupFletes({
    trips: [trip],
    expenses: [expense],
    trash: [trashed],
  })

  deepStrictEqual(await setup.service.loadTrips(), [trip])
  deepStrictEqual(await setup.service.loadExpenses(), [expense])
  deepStrictEqual(await setup.service.loadTrash(), [trashed])
  deepStrictEqual(await setup.service.loadTrip('flete-1'), trip)
  deepStrictEqual(
    await setup.store.readSection('user-a', offlineSnapshotKeys.trips),
    [trip],
  )
  deepStrictEqual(
    await setup.store.readSection('user-a', offlineSnapshotKeys.expenses),
    [expense],
  )
  deepStrictEqual(
    await setup.store.readSection('user-a', offlineSnapshotKeys.trash),
    [trashed],
  )
  deepStrictEqual(
    await setup.store.readSection('user-a', offlineSnapshotKeys.tripDetail('flete-1')),
    { trip },
  )

  setup.goOffline()
  const requestsBefore = setup.api.requests.length
  deepStrictEqual(await setup.service.loadTrips(), [trip])
  deepStrictEqual(await setup.service.loadExpenses(), [expense])
  deepStrictEqual(await setup.service.loadTrash(), [trashed])
  deepStrictEqual(await setup.service.loadTrip('flete-1'), trip)
  strictEqual(setup.api.requests.length, requestsBefore)

  const coldEnv = createFakeEnvironment(false)
  const coldCore = createOfflineCore({
    store: setup.store,
    connectionEnvironment: coldEnv,
  })
  coldCore.setActiveAccountId('user-a')
  const coldService = createOfflineFletesService({
    core: coldCore,
    fetchImpl: setup.api.fetchImpl,
    autoStart: false,
  })
  deepStrictEqual(await coldService.loadTrips(), [trip])
  deepStrictEqual(await coldService.loadExpenses(), [expense])
  deepStrictEqual(await coldService.loadTrash(), [trashed])
  deepStrictEqual(await coldService.loadTrip('flete-1'), trip)
  strictEqual(setup.api.requests.length, requestsBefore)

  const failing = await setupFletes({
    fetchFactory: () => (async () =>
      new Response(JSON.stringify({ error: { message: 'caído' } }), {
        status: 500,
      })) as typeof fetch,
  })
  await rejects(failing.service.loadTrips(), (error: unknown) => {
    ok(error instanceof RequestError)
    strictEqual(error.kind, 'http')
    strictEqual(error.status, 500)
    return true
  })
  await rejects(failing.service.loadTrip('inexistente'), (error: unknown) => {
    ok(error instanceof RequestError)
    strictEqual(error.kind, 'http')
    strictEqual(error.status, 500)
    return true
  })
})

test('mutaciones offline de fletes aplican optimismo, validan reglas y bloquean terminados', async () => {
  const base = sampleTrip({
    id: 'flete-1',
    fuelLoads: [
      sampleFuelLoad({
        id: 'carga-1',
        amount: 1000,
        paymentMethod: 'shell',
        fuelDate: '2026-05-10',
        fuelGuide: 'G-1',
      }),
    ],
  })
  const setup = await setupFletes({ trips: [base] })
  await setup.service.loadTrips()
  await setup.service.loadExpenses()
  await setup.service.loadTrip('flete-1')
  setup.goOffline()

  const created = sampleTrip({
    id: 'flete-2',
    date: '2026-05-11',
    deliveryDate: '2026-05-15',
    freightValue: 1500,
  })
  deepStrictEqual(await setup.service.createTrip(created), created)

  const updated = await setup.service.updateTrip({ ...created, notes: 'offline' })
  strictEqual(updated.notes, 'offline')

  await rejects(setup.service.setTripFinished('flete-1', true), (error) =>
    expectOfflineActionError(error, 'invalid'),
  )
  strictEqual(await setup.service.pendingCountForActive(), 2)
  const detailBefore = await setup.store.readSection<{ trip: Trip }>(
    'user-a',
    offlineSnapshotKeys.tripDetail('flete-1'),
  )
  strictEqual(detailBefore?.trip.finished, false)

  const ready = await setup.service.updateTrip({
    ...base,
    deliveryDate: '2026-05-15',
    freightValue: 5000,
  })
  strictEqual(ready.deliveryDate, '2026-05-15')
  const finished = await setup.service.setTripFinished('flete-1', true)
  strictEqual(finished.finished, true)

  await rejects(
    setup.service.updateTrip({ ...finished, notes: 'no permitido' }),
    (error) => expectOfflineActionError(error, 'locked'),
  )
  await rejects(
    setup.service.replaceTripExpenses('flete-1', [
      sampleExpense({ id: 'gasto-bloqueado', tripId: 'flete-1', category: 'toll' }),
    ]),
    (error) => expectOfflineActionError(error, 'locked'),
  )
  strictEqual(await setup.service.pendingCountForActive(), 4)

  const credit = await setup.service.setCreditPaid(
    'flete-1',
    'carga-1',
    true,
    '2026-05-16T10:00:00.000Z',
  )
  strictEqual(credit.finished, true)
  strictEqual(credit.fuelLoads[0]?.creditPaid, true)
  strictEqual(credit.fuelLoads[0]?.creditPaidAt, '2026-05-16T10:00:00.000Z')

  const reopened = await setup.service.setTripFinished('flete-1', false)
  strictEqual(reopened.finished, false)

  const operations = await setup.service.listPendingOutbox()
  deepStrictEqual(
    operations.map((operation) => operation.kind),
    [
      'trip.create',
      'trip.update',
      'trip.update',
      'trip.finish',
      'credit.paid',
      'trip.reopen',
    ],
  )
  strictEqual(setup.api.requests.filter((request) => request.method !== 'GET').length, 0)
  const trips = await setup.service.loadTrips()
  strictEqual(trips.find((trip) => trip.id === 'flete-1')?.finished, false)
  strictEqual(trips.find((trip) => trip.id === 'flete-2')?.notes, 'offline')
})

test('mutaciones offline de gastos respetan validación, lock y formas de respuesta', async () => {
  const activeTrip = sampleTrip({ id: 'flete-1' })
  const finishedTrip = sampleTrip({ id: 'flete-2', finished: true })
  const existing = sampleExpense({
    id: 'gasto-1',
    tripId: 'flete-1',
    category: 'toll',
    concept: 'Peaje',
    amount: 100,
  })
  const finishedExpense = sampleExpense({
    id: 'gasto-2',
    tripId: 'flete-2',
    category: 'food',
    concept: 'Almuerzo',
    amount: 20,
  })
  const setup = await setupFletes({
    trips: [activeTrip, finishedTrip],
    expenses: [existing, finishedExpense],
  })
  await setup.service.loadTrips()
  await setup.service.loadExpenses()
  setup.goOffline()

  await rejects(
    setup.service.replaceTripExpenses('flete-1', [
      sampleExpense({
        id: 'gasto-otros',
        tripId: 'flete-1',
        category: 'other',
        concept: '   ',
      }),
    ]),
    (error) => expectOfflineActionError(error, 'invalid'),
  )
  strictEqual(await setup.service.pendingCountForActive(), 0)

  const newExpense = sampleExpense({
    id: 'gasto-3',
    tripId: 'otro',
    category: 'toll',
    concept: 'Peaje nuevo',
    amount: 120,
  })
  strictEqual(await setup.service.replaceTripExpenses('flete-1', [newExpense]), undefined)
  strictEqual(await setup.service.pendingCountForActive(), 1)
  const afterReplace = await setup.service.loadExpenses()
  deepStrictEqual(
    afterReplace.map((expense) => expense.id),
    ['gasto-2', 'gasto-3'],
  )
  strictEqual(afterReplace[1]?.tripId, 'flete-1')
  strictEqual(afterReplace[1]?.concept, 'Peaje nuevo')

  await rejects(
    setup.service.replaceAllExpenses(
      [sampleExpense({ id: 'gasto-3', tripId: 'flete-1', category: 'toll', concept: 'Peaje', amount: 120 })],
      ['gasto-2'],
    ),
    (error) => expectOfflineActionError(error, 'locked'),
  )
  strictEqual(await setup.service.pendingCountForActive(), 1)

  const changed = sampleExpense({
    id: 'gasto-3',
    tripId: 'flete-1',
    category: 'toll',
    concept: 'Peaje actualizado',
    amount: 150,
  })
  const applied = await setup.service.replaceAllExpenses([changed], [])
  deepStrictEqual(
    applied.map((expense) => expense.id),
    ['gasto-2', 'gasto-3'],
  )
  strictEqual(applied[1]?.concept, 'Peaje actualizado')
  strictEqual(await setup.service.pendingCountForActive(), 2)

  await rejects(
    setup.service.replaceAllExpenses(
      [sampleExpense({ id: 'gasto-4', tripId: 'flete-2', category: 'food', concept: 'Cena' })],
      [],
    ),
    (error) => expectOfflineActionError(error, 'locked'),
  )
  strictEqual(await setup.service.pendingCountForActive(), 2)

  const operations = await setup.service.listPendingOutbox()
  deepStrictEqual(
    operations.map((operation) => operation.kind),
    ['trip-expenses.replace', 'expense.replaceAll'],
  )
})

test('papelera, restauración, purga y créditos offline conservan snapshot y contadores', async () => {
  const trip = sampleTrip({
    id: 'flete-1',
    fuelLoads: [
      sampleFuelLoad({
        id: 'carga-shell',
        amount: 1000,
        paymentMethod: 'shell',
        fuelDate: '2026-05-10',
        fuelGuide: 'G-1',
      }),
      sampleFuelLoad({ id: 'carga-cash', amount: 500, paymentMethod: 'cash' }),
    ],
  })
  const expense = sampleExpense({ id: 'gasto-1', tripId: 'flete-1', concept: 'Peaje' })
  const setup = await setupFletes({ trips: [trip], expenses: [expense] })
  await setup.service.loadTrips()
  await setup.service.loadExpenses()
  await setup.service.loadTrash()
  setup.goOffline()

  await rejects(
    setup.service.setCreditPaid('flete-1', 'carga-cash', true),
    (error) => expectOfflineActionError(error, 'invalid'),
  )
  strictEqual(await setup.service.pendingCountForActive(), 0)

  const paid = await setup.service.setCreditPaid('flete-1', 'carga-shell', true)
  strictEqual(paid.fuelLoads[0]?.creditPaid, true)
  strictEqual(paid.fuelLoads[0]?.creditPaidAt, new Date(FIXED_NOW).toISOString())
  const unpaid = await setup.service.setCreditPaid('flete-1', 'carga-shell', false)
  strictEqual(unpaid.fuelLoads[0]?.creditPaid, false)
  strictEqual(unpaid.fuelLoads[0]?.creditPaidAt, null)
  const paidAgain = await setup.service.setCreditPaid('flete-1', 'carga-shell', true)
  strictEqual(paidAgain.fuelLoads[0]?.creditPaid, true)

  strictEqual(await setup.service.trashTrip('flete-1'), undefined)
  deepStrictEqual(await setup.service.loadTrips(), [])
  deepStrictEqual(await setup.service.loadExpenses(), [])
  const trash = await setup.service.loadTrash()
  strictEqual(trash.length, 1)
  strictEqual(trash[0]?.id, 'flete-1')
  strictEqual(trash[0]?.deletedAt, new Date(FIXED_NOW).toISOString())
  strictEqual(trash[0]?.expenses.length, 1)
  strictEqual(trash[0]?.expenses[0]?.id, 'gasto-1')

  const restored = await setup.service.restoreTrip(trash[0] as TrashedTrip)
  strictEqual(restored.id, 'flete-1')
  deepStrictEqual(restored.expenses, [])
  deepStrictEqual(await setup.service.loadTrash(), [])
  strictEqual((await setup.service.loadTrips()).length, 1)
  strictEqual((await setup.service.loadExpenses())[0]?.id, 'gasto-1')

  await setup.service.trashTrip('flete-1')
  strictEqual(await setup.service.permanentlyDeleteTrip('flete-1'), undefined)
  deepStrictEqual(await setup.service.loadTrash(), [])
  deepStrictEqual(await setup.service.loadTrips(), [])
  deepStrictEqual(await setup.service.loadExpenses(), [])

  const operations = await setup.service.listPendingOutbox()
  deepStrictEqual(
    operations.map((operation) => operation.kind),
    [
      'credit.paid',
      'credit.paid',
      'credit.paid',
      'trip.trash',
      'trip.restore',
      'trip.trash',
      'trip.purge',
    ],
  )
  strictEqual(await setup.service.pendingCountForActive(), 7)
  const counts = pendingCountsByEntityOf(operations)
  strictEqual(counts[tripPendingKey('flete-1')], 7)
  strictEqual(counts[creditPendingKey('flete-1', 'carga-shell')], 3)
  strictEqual(counts[expensePendingKey('gasto-1')], undefined)
})

test('online con cola vacía conserva la API, actualiza snapshots/caché y mantiene 409', async () => {
  const base = sampleTrip({ id: 'flete-1' })
  const finished = sampleTrip({ id: 'flete-fin', finished: true, notes: 'cerrado' })
  const setup = await setupFletes({
    trips: [base, finished],
    withQueryClient: true,
  })
  await setup.service.loadTrips()
  setup.queryClient.setQueryData(queryKeys.trips, [base, finished])

  await rejects(
    setup.service.updateTrip({ ...finished, notes: 'editado' }),
    (error: unknown) => {
      ok(error instanceof RequestError)
      strictEqual(error.kind, 'http')
      strictEqual(error.status, 409)
      return true
    },
  )
  strictEqual(await setup.service.pendingCountForActive(), 0)
  const snapshotAfter409 = await setup.store.readSection<Trip[]>(
    'user-a',
    offlineSnapshotKeys.trips,
  )
  strictEqual(snapshotAfter409?.find((trip) => trip.id === 'flete-fin')?.notes, 'cerrado')

  const created = sampleTrip({ id: 'flete-nuevo', notes: 'online' })
  const saved = await setup.service.createTrip(created)
  strictEqual(saved.id, 'flete-nuevo')
  strictEqual(await setup.service.pendingCountForActive(), 0)
  const post = setup.api.requests.find(
    (request) => request.method === 'POST' && request.path === '/trips',
  )
  ok(post !== undefined)
  const { expenses: _expenses, ...createdWithoutExpenses } = created
  deepStrictEqual(post.body, createdWithoutExpenses)
  const cachedTrips = setup.queryClient.getQueryData<Trip[]>(queryKeys.trips) ?? []
  ok(cachedTrips.some((trip) => trip.id === 'flete-nuevo'))
  const snapshotTrips =
    (await setup.store.readSection<Trip[]>('user-a', offlineSnapshotKeys.trips)) ?? []
  ok(snapshotTrips.some((trip) => trip.id === 'flete-nuevo'))
})

test('un fallo de conectividad en escritura online cae a cola local y sincroniza después', async () => {
  const base = sampleTrip({ id: 'flete-1', notes: 'base' })
  let failUpdate = true
  const setup = await setupFletes({
    trips: [base],
    fetchFactory: (api) => async (input, init) => {
      const method = (init?.method ?? 'GET').toUpperCase()
      if (failUpdate && method === 'PUT' && readPath(input) === '/trips/flete-1') {
        throw new TypeError('Failed to fetch')
      }
      return api.fetchImpl(input, init)
    },
  })
  await setup.service.loadTrips()
  await setup.service.loadTrip('flete-1')

  const optimistic = await setup.service.updateTrip({ ...base, notes: 'local' })
  strictEqual(optimistic.notes, 'local')
  await tick()
  strictEqual(await setup.service.pendingCountForActive(), 1)
  const ops = await setup.service.listPendingOutbox()
  strictEqual(ops[0]?.kind, 'trip.update')
  strictEqual(ops[0]?.payload !== undefined, true)

  setup.goOnline()
  failUpdate = false
  setup.api.requests.length = 0
  await setup.service.runSyncNow()
  strictEqual(await setup.service.pendingCountForActive(), 0)
  const updateRequest = setup.api.requests.find(
    (request) => request.method === 'PUT' && request.path === '/trips/flete-1',
  )
  ok(updateRequest !== undefined)
  strictEqual(updateRequest.headers.get('Idempotency-Key'), ops[0]?.opId)
  strictEqual(setup.api.trips().find((trip) => trip.id === 'flete-1')?.notes, 'local')
})

test('un 503 en escritura online cae a cola local y conserva la forma optimista', async () => {
  const setup = await setupFletes({
    fetchFactory: (api) => async (input, init) => {
      const method = (init?.method ?? 'GET').toUpperCase()
      if (method === 'POST' && readPath(input) === '/trips') {
        return new Response(JSON.stringify({ error: { message: 'Servidor caído' } }), {
          status: 503,
        })
      }
      return api.fetchImpl(input, init)
    },
  })
  setup.goOnline()
  const created = sampleTrip({ id: 'flete-503', notes: 'optimista' })
  deepStrictEqual(await setup.service.createTrip(created), created)
  await tick()
  strictEqual(await setup.service.pendingCountForActive(), 1)
  const ops = await setup.service.listPendingOutbox()
  strictEqual(ops[0]?.kind, 'trip.create')
  strictEqual(setup.api.trips().some((trip) => trip.id === 'flete-503'), false)
  const snapshot =
    (await setup.store.readSection<Trip[]>('user-a', offlineSnapshotKeys.trips)) ?? []
  strictEqual(snapshot.find((trip) => trip.id === 'flete-503')?.notes, 'optimista')
})

test('sync FIFO ejecuta todos los tipos con Idempotency-Key y actualiza snapshots y caché', async () => {
  const baseTrip = sampleTrip({
    id: 'flete-1',
    fuelLoads: [
      sampleFuelLoad({
        id: 'carga-1',
        amount: 1000,
        paymentMethod: 'shell',
        fuelDate: '2026-05-10',
        fuelGuide: 'G-1',
      }),
    ],
  })
  const newTrip = sampleTrip({
    id: 'flete-nuevo',
    date: '2026-06-01',
    deliveryDate: '2026-06-02',
    freightValue: 250000,
  })
  const trashTrip = sampleTrip({ id: 'flete-3', notes: 'a papelera' })
  const restoreBase = sampleTrip({
    id: 'flete-restaurar',
    finished: true,
    notes: 'restaurar',
  })
  const trashedRestore: TrashedTrip = {
    ...restoreBase,
    deletedAt: '2026-06-02T00:00:00.000Z',
    expenses: [
      sampleExpense({
        id: 'gasto-restaurado',
        tripId: 'flete-restaurar',
        category: 'food',
        concept: 'Almuerzo',
        amount: 10,
      }),
    ],
  }
  const purgeBase = sampleTrip({ id: 'flete-purgar' })
  const trashedPurge: TrashedTrip = {
    ...purgeBase,
    deletedAt: '2026-06-03T00:00:00.000Z',
    expenses: [],
  }
  const initialExpense = sampleExpense({
    id: 'gasto-1',
    tripId: 'flete-1',
    category: 'toll',
    concept: 'Peaje',
    amount: 100,
  })
  const setup = await setupFletes({
    trips: [baseTrip, trashTrip],
    expenses: [initialExpense],
    trash: [trashedRestore, trashedPurge],
    withQueryClient: true,
  })
  const trips0 = await setup.service.loadTrips()
  const expenses0 = await setup.service.loadExpenses()
  const trash0 = await setup.service.loadTrash()
  setup.queryClient.setQueryData(queryKeys.trips, trips0)
  setup.queryClient.setQueryData(queryKeys.expenses, expenses0)
  setup.queryClient.setQueryData(queryKeys.trash, trash0)
  setup.goOffline()

  await setup.service.createTrip(newTrip)
  await setup.service.updateTrip({ ...newTrip, notes: 'actualizado' })
  await setup.service.setCreditPaid('flete-1', 'carga-1', true, '2026-06-10T10:00:00.000Z')
  await setup.service.setCreditPaid('flete-1', 'carga-1', false)
  await setup.service.replaceTripExpenses('flete-nuevo', [
    sampleExpense({
      id: 'gasto-nuevo',
      tripId: 'flete-nuevo',
      category: 'toll',
      concept: 'Peaje ruta',
      amount: 50,
    }),
  ])
  await setup.service.replaceAllExpenses(
    [
      sampleExpense({
        id: 'gasto-nuevo',
        tripId: 'flete-nuevo',
        category: 'toll',
        concept: 'Peaje actualizado',
        amount: 60,
      }),
      sampleExpense({
        id: 'gasto-nuevo-2',
        tripId: 'flete-1',
        category: 'food',
        concept: 'Café',
        amount: 5,
      }),
    ],
    ['gasto-1'],
  )
  await setup.service.setTripFinished('flete-nuevo', true)
  await setup.service.setTripFinished('flete-nuevo', false)
  await setup.service.trashTrip('flete-3')
  await setup.service.restoreTrip(trashedRestore)
  await setup.service.permanentlyDeleteTrip('flete-purgar')

  const operations = await setup.service.listPendingOutbox()
  deepStrictEqual(
    operations.map((operation) => operation.kind),
    [
      'trip.create',
      'trip.update',
      'credit.paid',
      'credit.paid',
      'trip-expenses.replace',
      'expense.replaceAll',
      'trip.finish',
      'trip.reopen',
      'trip.trash',
      'trip.restore',
      'trip.purge',
    ],
  )
  strictEqual(setup.api.requests.filter((request) => request.method !== 'GET').length, 0)

  setup.goOnline()
  setup.api.requests.length = 0
  const summary = await setup.service.runSyncNow()
  strictEqual(summary.succeeded, 11)
  strictEqual(summary.conflicts, 0)
  strictEqual(summary.retries, 0)
  strictEqual(summary.paused, false)
  strictEqual(await setup.service.pendingCountForActive(), 0)
  strictEqual((await setup.service.listConflicts()).length, 0)
  const counts = pendingCountsByEntityOf(operations)
  strictEqual(counts[tripPendingKey('flete-nuevo')], 6)
  strictEqual(counts[expensePendingKey('gasto-nuevo')], 2)
  strictEqual(counts[expensePendingKey('gasto-nuevo-2')], 1)
  strictEqual(counts[expensePendingKey('gasto-1')], 1)

  const mutations = setup.api.requests.filter((request) => request.method !== 'GET')
  deepStrictEqual(
    mutations.map((request) => `${request.method} ${request.path}`),
    [
      'POST /trips',
      'PUT /trips/flete-nuevo',
      'PUT /trips/flete-1/fuel-loads/carga-1/credit',
      'PUT /trips/flete-1/fuel-loads/carga-1/credit',
      'PUT /trips/flete-nuevo/expenses',
      'PUT /expenses',
      'PUT /trips/flete-nuevo/finished',
      'PUT /trips/flete-nuevo/finished',
      'DELETE /trips/flete-3',
      'POST /trips/flete-restaurar/restore',
      'DELETE /trips/flete-purgar/permanent',
    ],
  )
  deepStrictEqual(
    mutations.map((request) => request.headers.get('Idempotency-Key')),
    operations.map((operation) => operation.opId),
  )

  const serverTrips = setup.api.trips()
  strictEqual(serverTrips.some((trip) => trip.id === 'flete-3'), false)
  strictEqual(serverTrips.some((trip) => trip.id === 'flete-purgar'), false)
  strictEqual(serverTrips.find((trip) => trip.id === 'flete-nuevo')?.finished, false)
  strictEqual(serverTrips.find((trip) => trip.id === 'flete-nuevo')?.notes, 'actualizado')
  strictEqual(serverTrips.find((trip) => trip.id === 'flete-1')?.fuelLoads[0]?.creditPaid, false)
  strictEqual(serverTrips.some((trip) => trip.id === 'flete-restaurar'), true)
  deepStrictEqual(
    setup.api.expenses().map((expense) => expense.id),
    ['gasto-nuevo', 'gasto-nuevo-2', 'gasto-restaurado'],
  )

  const snapshotTrips =
    (await setup.store.readSection<Trip[]>('user-a', offlineSnapshotKeys.trips)) ?? []
  ok(snapshotTrips.some((trip) => trip.id === 'flete-nuevo'))
  ok(snapshotTrips.some((trip) => trip.id === 'flete-restaurar'))
  strictEqual(snapshotTrips.some((trip) => trip.id === 'flete-3'), false)
  const snapshotTrash =
    (await setup.store.readSection<TrashedTrip[]>('user-a', offlineSnapshotKeys.trash)) ?? []
  deepStrictEqual(snapshotTrash.map((trip) => trip.id), ['flete-3'])
  const snapshotExpenses =
    (await setup.store.readSection<Expense[]>('user-a', offlineSnapshotKeys.expenses)) ?? []
  deepStrictEqual(snapshotExpenses.map((expense) => expense.id), [
    'gasto-nuevo',
    'gasto-nuevo-2',
    'gasto-restaurado',
  ])
  const cachedTrips = setup.queryClient.getQueryData<Trip[]>(queryKeys.trips) ?? []
  strictEqual(cachedTrips.find((trip) => trip.id === 'flete-nuevo')?.notes, 'actualizado')
  strictEqual(cachedTrips.some((trip) => trip.id === 'flete-3'), false)
})

test('una respuesta incierta ya aplicada en servidor se reconoce y no se reenvía', async () => {
  const base = sampleTrip({ id: 'flete-1', notes: 'base' })
  let putCalls = 0
  const setup = await setupFletes({
    trips: [base],
    fetchFactory: (api) => async (input, init) => {
      const method = (init?.method ?? 'GET').toUpperCase()
      const path = readPath(input)
      if (method === 'PUT' && path === '/trips/flete-1') {
        putCalls += 1
        await api.fetchImpl(input, init)
        throw new DOMException('respuesta perdida', 'TimeoutError')
      }
      return api.fetchImpl(input, init)
    },
  })
  await setup.service.loadTrips()
  await setup.service.loadTrip('flete-1')
  setup.goOnline()

  const optimistic = await setup.service.updateTrip({ ...base, notes: 'aplicado' })
  strictEqual(optimistic.notes, 'aplicado')
  for (let attempt = 0; attempt < 50; attempt += 1) {
    if ((await setup.service.pendingCountForActive()) === 0) break
    await tick()
  }
  if ((await setup.service.pendingCountForActive()) > 0) {
    setup.goOnline()
    await setup.service.runSyncNow()
  }

  strictEqual(await setup.service.pendingCountForActive(), 0)
  strictEqual((await setup.service.listConflicts()).length, 0)
  strictEqual(putCalls, 1)
  strictEqual(setup.api.trips().find((trip) => trip.id === 'flete-1')?.notes, 'aplicado')
  strictEqual(
    (await setup.store.readSection<{ trip: Trip }>(
      'user-a',
      offlineSnapshotKeys.tripDetail('flete-1'),
    ))?.trip.notes,
    'aplicado',
  )
})

async function setupConflictScenario(): Promise<{
  setup: SetupState
  base: Trip
  conflictId: string
}> {
  const base = sampleTrip({ id: 'flete-1', notes: 'base' })
  const setup = await setupFletes({ trips: [base], withQueryClient: true })
  await setup.service.loadTrips()
  await setup.service.loadTrip('flete-1')
  setup.queryClient.setQueryData(queryKeys.trips, [base])
  setup.goOffline()
  await setup.service.updateTrip({ ...base, notes: 'local' })
  setup.goOnline()
  setup.api.setTrips([
    { ...base, notes: 'remoto', updatedAt: '2026-06-01T00:00:00.000Z' },
  ])
  const summary = await setup.service.runSyncNow()
  strictEqual(summary.conflicts, 1)
  strictEqual(summary.paused, true)
  const conflicts = await setup.service.listConflicts()
  strictEqual(conflicts.length, 1)
  const conflict = conflicts[0]
  ok(conflict !== undefined)
  strictEqual(conflict.reason, 'base-mismatch')
  strictEqual(await setup.service.pendingCountForActive(), 0)
  deepStrictEqual(conflict.serverState, {
    ...base,
    notes: 'remoto',
    updatedAt: '2026-06-01T00:00:00.000Z',
  })
  return { setup, base, conflictId: conflict.conflictId }
}

test('conflicto: retry reenvía sobre base refrescada y conserva el cambio local', async () => {
  const { setup, conflictId, base } = await setupConflictScenario()
  setup.api.requests.length = 0
  const summary = await setup.service.resolveConflict(conflictId, 'retry')
  strictEqual(summary.succeeded, 1)
  strictEqual((await setup.service.listConflicts()).length, 0)
  strictEqual(await setup.service.pendingCountForActive(), 0)
  strictEqual(setup.api.trips().find((trip) => trip.id === 'flete-1')?.notes, 'local')
  const snapshot =
    (await setup.store.readSection<{ trip: Trip }>(
      'user-a',
      offlineSnapshotKeys.tripDetail('flete-1'),
    ))?.trip
  strictEqual(snapshot?.notes, 'local')
  const put = setup.api.requests.find(
    (request) => request.method === 'PUT' && request.path === '/trips/flete-1',
  )
  ok(put !== undefined)
  ok((put.headers.get('Idempotency-Key') ?? '').length > 0)
  const serverTrip = setup.api.trips().find((trip) => trip.id === 'flete-1')
  ok(serverTrip !== undefined)
  ok(snapshotHashOf(serverTrip) !== snapshotHashOf(base))
})

test('conflicto: discard-local descarta la operación y restaura el snapshot del servidor', async () => {
  const { setup, conflictId } = await setupConflictScenario()
  const mutationsBefore = setup.api.requests.filter((request) => request.method !== 'GET').length
  await setup.service.resolveConflict(conflictId, 'discard-local')
  strictEqual((await setup.service.listConflicts()).length, 0)
  strictEqual(await setup.service.pendingCountForActive(), 0)
  const snapshot =
    (await setup.store.readSection<{ trip: Trip }>(
      'user-a',
      offlineSnapshotKeys.tripDetail('flete-1'),
    ))?.trip
  strictEqual(snapshot?.notes, 'remoto')
  const cachedTrips = setup.queryClient.getQueryData<Trip[]>(queryKeys.trips) ?? []
  strictEqual(cachedTrips.find((trip) => trip.id === 'flete-1')?.notes, 'remoto')
  strictEqual(
    setup.api.requests.filter((request) => request.method !== 'GET').length,
    mutationsBefore,
  )
  strictEqual(setup.api.trips().find((trip) => trip.id === 'flete-1')?.notes, 'remoto')
})

test('conflicto: reload-server descarta la operación y refresca con el estado más reciente', async () => {
  const { setup, conflictId, base } = await setupConflictScenario()
  setup.api.setTrips([
    { ...base, notes: 'remoto-2', updatedAt: '2026-06-02T00:00:00.000Z' },
  ])
  await setup.service.resolveConflict(conflictId, 'reload-server')
  strictEqual((await setup.service.listConflicts()).length, 0)
  strictEqual(await setup.service.pendingCountForActive(), 0)
  const snapshot =
    (await setup.store.readSection<{ trip: Trip }>(
      'user-a',
      offlineSnapshotKeys.tripDetail('flete-1'),
    ))?.trip
  strictEqual(snapshot?.notes, 'remoto-2')
  strictEqual(setup.api.trips().find((trip) => trip.id === 'flete-1')?.notes, 'remoto-2')
})

test('sync 401 conserva outbox, limpia solo sesión y expone sesión vencida', async () => {
  const base = sampleTrip({ id: 'flete-1', notes: 'base' })
  let expiredContext: { accountId: string; kind: string } | null = null
  const setup = await setupFletes({
    trips: [base],
    fetchFactory: (api) => async (input, init) => {
      const method = (init?.method ?? 'GET').toUpperCase()
      const path = readPath(input)
      if (method === 'PUT' && path === '/trips/flete-1') {
        return new Response(JSON.stringify({ error: { message: 'No autenticado' } }), {
          status: 401,
        })
      }
      return api.fetchImpl(input, init)
    },
    serviceOptions: {
      onAuthExpired: (context) => {
        expiredContext = {
          accountId: context.accountId,
          kind: context.operation.kind,
        }
      },
    },
  })
  await setup.service.loadTrips()
  await setup.service.loadTrip('flete-1')
  setup.goOffline()
  await setup.service.updateTrip({ ...base, notes: 'local' })
  setup.goOnline()

  const summary = await setup.service.runSyncNow()
  ok(summary.unauthorized)
  strictEqual(summary.paused, true)
  strictEqual(summary.skipReason, 'unauthorized')
  strictEqual(await setup.service.pendingCountForActive(), 1)
  strictEqual((await setup.service.listConflicts()).length, 0)
  strictEqual(await setup.core.store.readSession('user-a'), null)
  strictEqual(setup.core.getSessionState().sessionExpired, true)
  strictEqual(setup.core.getSessionState().expiredAccountId, 'user-a')
  const snapshotTrips =
    (await setup.store.readSection<Trip[]>('user-a', offlineSnapshotKeys.trips)) ?? []
  strictEqual(snapshotTrips.find((trip) => trip.id === 'flete-1')?.notes, 'local')
  deepStrictEqual(expiredContext, { accountId: 'user-a', kind: 'trip.update' })
  await setup.core.saveSession(authUser())
  strictEqual(setup.core.getSessionState().sessionExpired, false)
})

test('sync 503 deja la operación en cola con backoff y sin conflictos', async () => {
  const base = sampleTrip({ id: 'flete-1', notes: 'base' })
  const setup = await setupFletes({
    trips: [base],
    fetchFactory: (api) => async (input, init) => {
      const method = (init?.method ?? 'GET').toUpperCase()
      const path = readPath(input)
      if (method === 'PUT' && path === '/trips/flete-1') {
        return new Response(JSON.stringify({ error: { message: 'Temporal' } }), {
          status: 503,
        })
      }
      return api.fetchImpl(input, init)
    },
  })
  await setup.service.loadTrips()
  await setup.service.loadTrip('flete-1')
  setup.goOffline()
  await setup.service.updateTrip({ ...base, notes: 'local' })
  setup.goOnline()

  const summary = await setup.service.runSyncNow()
  strictEqual(summary.retries, 1)
  strictEqual(summary.paused, true)
  strictEqual(summary.skipReason, 'backoff')
  strictEqual(await setup.service.pendingCountForActive(), 1)
  strictEqual((await setup.service.listConflicts()).length, 0)
  const queued = await setup.service.listPendingOutbox()
  strictEqual(queued[0]?.retries, 1)
  strictEqual(queued[0]?.status, 'pending')
  ok(queued[0]?.nextAttemptAt !== null)
  strictEqual(setup.core.connection.getSnapshot().status, 'server_unavailable')
  strictEqual(
    (await setup.store.readSection<{ trip: Trip }>(
      'user-a',
      offlineSnapshotKeys.tripDetail('flete-1'),
    ))?.trip.notes,
    'local',
  )
})

test('las lecturas offline normalizan abonos históricos sin categoría y descartan filas vacías', async () => {
  const setup = await setupFletes()
  const legacyAdvance = {
    id: 'abono-legado',
    date: '2026-12-02',
    concept: '  Peaje y petróleo  ',
    amount: 50000,
  }
  const emptyAdvance = { id: 'abono-vacio', date: '', concept: '', amount: null }
  const legacyTrip = {
    ...sampleTrip({ id: 'flete-legado', date: '2026-12-01', deliveryDate: '2026-12-10' }),
    advances: [legacyAdvance, emptyAdvance],
    fuelLoads: [sampleFuelLoad()],
  } as unknown as Trip
  const legacyTrash: TrashedTrip = {
    ...legacyTrip,
    id: 'flete-papelera',
    deletedAt: '2026-12-03T00:00:00.000Z',
    expenses: [],
  }
  await setup.store.writeSection('user-a', offlineSnapshotKeys.trips, [legacyTrip])
  await setup.store.writeSection('user-a', offlineSnapshotKeys.tripDetail('flete-legado'), {
    trip: legacyTrip,
  })
  await setup.store.writeSection('user-a', offlineSnapshotKeys.trash, [legacyTrash])
  setup.goOffline()

  const expectedAdvance = { ...legacyAdvance, category: null }
  const trips = await setup.service.loadTrips()
  deepStrictEqual(trips, [{ ...legacyTrip, advances: [expectedAdvance], fuelLoads: [] }])
  deepStrictEqual((await setup.service.loadTrip('flete-legado'))?.advances, [expectedAdvance])
  deepStrictEqual((await setup.service.loadTrip('flete-legado'))?.fuelLoads, [])
  const trash = await setup.service.loadTrash()
  deepStrictEqual(trash[0]?.advances, [expectedAdvance])
  deepStrictEqual(trash[0]?.fuelLoads, [])
})

test('las mutaciones offline validan abonos y gastos e ignoran filas placeholder vacías', async () => {
  const active = sampleTrip({ id: 'flete-1' })
  const setup = await setupFletes({ trips: [active] })
  await setup.service.loadTrips()
  await setup.service.loadExpenses()
  await setup.service.loadTrip('flete-1')
  setup.goOffline()

  await rejects(
    setup.service.createTrip(
      sampleTrip({
        id: 'flete-abono-sin-categoria',
        advances: [
          sampleAdvance({ id: 'a1', concept: 'Peaje', amount: 5000, category: null }),
        ],
      }),
    ),
    (error) => expectOfflineActionError(error, 'invalid'),
  )
  strictEqual(await setup.service.pendingCountForActive(), 0)

  await rejects(
    setup.service.createTrip(
      sampleTrip({
        id: 'flete-abono-otro-vacio',
        advances: [
          sampleAdvance({ id: 'a2', concept: '   ', amount: 5000, category: 'other' }),
        ],
      }),
    ),
    (error) => {
      ok(error instanceof OfflineActionError)
      strictEqual(error.actionError.kind, 'invalid')
      strictEqual(error.actionError.message, 'Completa la descripción del abono Otros')
      return true
    },
  )
  strictEqual(await setup.service.pendingCountForActive(), 0)

  const saved = await setup.service.createTrip(
    sampleTrip({
      id: 'flete-abonos-validos',
      advances: [
        sampleAdvance({ id: 'vacio', category: null }),
        sampleAdvance({ id: 'a-otro', category: 'other', concept: '  Peaje  ', amount: 1000 }),
        sampleAdvance({ id: 'a-peaje', category: 'toll', concept: '  legado  ', amount: 500 }),
      ],
    }),
  )
  strictEqual(saved.advances.length, 2)
  strictEqual(saved.advances[0]?.category, 'other')
  strictEqual(saved.advances[0]?.concept, 'Peaje')
  strictEqual(saved.advances[1]?.category, 'toll')
  strictEqual(saved.advances[1]?.concept, '  legado  ')
  strictEqual(await setup.service.pendingCountForActive(), 1)

  await rejects(
    setup.service.replaceTripExpenses('flete-1', [
      sampleExpense({
        id: 'gasto-sin-categoria',
        tripId: 'flete-1',
        category: null,
        concept: 'Peaje',
        amount: 1000,
      }),
    ]),
    (error) => expectOfflineActionError(error, 'invalid'),
  )
  await rejects(
    setup.service.replaceTripExpenses('flete-1', [
      sampleExpense({ id: 'gasto-otro-vacio', tripId: 'flete-1', category: 'other', concept: '   ' }),
    ]),
    (error) => {
      ok(error instanceof OfflineActionError)
      strictEqual(error.actionError.kind, 'invalid')
      strictEqual(error.actionError.message, 'Completa la descripción del gasto Otros')
      return true
    },
  )
  strictEqual(await setup.service.pendingCountForActive(), 1)

  const validExpense = sampleExpense({
    id: 'gasto-ok',
    tripId: 'flete-1',
    category: 'toll',
    concept: 'Peaje',
    amount: 1000,
  })
  await setup.service.replaceTripExpenses('flete-1', [newExpense('flete-1'), validExpense])
  deepStrictEqual((await setup.service.loadExpenses()).map((expense) => expense.id), ['gasto-ok'])
  strictEqual(await setup.service.pendingCountForActive(), 2)

  const applied = await setup.service.replaceAllExpenses(
    [
      newExpense('flete-1'),
      sampleExpense({
        id: 'gasto-global',
        tripId: 'flete-1',
        category: 'food',
        concept: 'Almuerzo',
        amount: 200,
      }),
    ],
    [],
  )
  deepStrictEqual(
    applied.map((expense) => expense.id),
    ['gasto-ok', 'gasto-global'],
  )
  strictEqual(await setup.service.pendingCountForActive(), 3)
  const ops = await setup.service.listPendingOutbox()
  const replaceOp = ops.find((operation) => operation.kind === 'trip-expenses.replace')
  ok(replaceOp !== undefined)
  deepStrictEqual(
    (replaceOp.payload as { expenses: Expense[] }).expenses.map((expense) => expense.id),
    ['gasto-ok'],
  )
  const allOp = ops.find((operation) => operation.kind === 'expense.replaceAll')
  ok(allOp !== undefined)
  deepStrictEqual(
    (allOp.payload as { changed: Expense[] }).changed.map((expense) => expense.id),
    ['gasto-global'],
  )
})

test('las cuentas aíslan outbox, snapshots y sincronización', async () => {
  const setup = await setupFletes()
  setup.goOffline()
  await setup.service.createTrip(sampleTrip({ id: 'flete-a' }))
  strictEqual(await setup.service.pendingCountForActive(), 1)

  await setup.core.saveSession(authUser({ id: 'user-b', email: 'b@example.test' }))
  await setup.service.createTrip(sampleTrip({ id: 'flete-b' }))
  strictEqual(await setup.service.pendingCountForActive(), 1)
  strictEqual((await setup.service.listPendingOutbox('user-a')).length, 1)
  strictEqual((await setup.service.listPendingOutbox('user-b')).length, 1)

  setup.core.setActiveAccountId('user-a')
  setup.goOnline()
  setup.api.requests.length = 0
  await setup.service.runSyncNow()
  strictEqual(await setup.service.pendingCountForActive('user-a'), 0)
  strictEqual(await setup.service.pendingCountForActive('user-b'), 1)
  deepStrictEqual(
    setup.api.trips().map((trip) => trip.id),
    ['flete-a'],
  )
  const snapshotA =
    (await setup.store.readSection<Trip[]>('user-a', offlineSnapshotKeys.trips)) ?? []
  const snapshotB =
    (await setup.store.readSection<Trip[]>('user-b', offlineSnapshotKeys.trips)) ?? []
  deepStrictEqual(snapshotA.map((trip) => trip.id), ['flete-a'])
  deepStrictEqual(snapshotB.map((trip) => trip.id), ['flete-b'])

  setup.core.setActiveAccountId('user-b')
  await setup.service.runSyncNow()
  strictEqual(await setup.service.pendingCountForActive('user-b'), 0)
  deepStrictEqual(
    setup.api.trips().map((trip) => trip.id).sort(),
    ['flete-a', 'flete-b'],
  )
})
