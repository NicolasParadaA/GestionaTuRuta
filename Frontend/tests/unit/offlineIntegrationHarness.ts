import type { Expense } from '../../src/features/fletes/domain/expense'
import type { FuelLoad } from '../../src/features/fletes/domain/fuelLoad'
import type { TrashedTrip, Trip } from '../../src/features/fletes/domain/trip'
import type { ConnectionEnvironment } from '../../src/shared/offline'
import type { OfflineUser } from '../../src/shared/offline/types'

export type FakeEnvironment = ConnectionEnvironment & {
  setOnline(value: boolean): void
  emitOnline(): void
  emitOffline(): void
}

export function createFakeEnvironment(initialOnline = true): FakeEnvironment {
  let online = initialOnline
  const onlineListeners = new Set<() => void>()
  const offlineListeners = new Set<() => void>()
  return {
    isOnline: () => online,
    onOnline(listener) {
      onlineListeners.add(listener)
      return () => onlineListeners.delete(listener)
    },
    onOffline(listener) {
      offlineListeners.add(listener)
      return () => offlineListeners.delete(listener)
    },
    setOnline(value: boolean) {
      online = value
    },
    emitOnline() {
      online = true
      for (const listener of [...onlineListeners]) listener()
    },
    emitOffline() {
      online = false
      for (const listener of [...offlineListeners]) listener()
    },
  }
}

export const tick = (): Promise<void> =>
  new Promise<void>((resolve) => setTimeout(resolve, 0))

export async function waitFor(
  predicate: () => boolean,
  label = 'espera',
): Promise<void> {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    if (predicate()) return
    await tick()
  }
  throw new Error(`Tiempo de espera agotado: ${label}`)
}

export type RecordedRequest = {
  url: string
  path: string
  method: string
  headers: Headers
  body: unknown
}

export type FakeApiOptions = {
  trips?: Trip[]
  expenses?: Expense[]
  trash?: TrashedTrip[]
}

const asRecord = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}

const textOf = (record: Record<string, unknown>, key: string): string =>
  typeof record[key] === 'string' ? (record[key] as string) : ''

const numberOrNull = (
  record: Record<string, unknown>,
  key: string,
): number | null => {
  const value = record[key]
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

const normalizePaymentMethod = (value: unknown): FuelLoad['paymentMethod'] =>
  value === 'cash' || value === 'shell' || value === 'copec' ? value : null

const parseLoad = (value: unknown): FuelLoad | null => {
  const record = asRecord(value)
  if (typeof record['id'] !== 'string') return null
  return {
    id: record['id'],
    odometer: numberOrNull(record, 'odometer'),
    liters: numberOrNull(record, 'liters'),
    amount: numberOrNull(record, 'amount'),
    paymentMethod: normalizePaymentMethod(record['paymentMethod']),
    fuelDate: textOf(record, 'fuelDate'),
    fuelGuide: textOf(record, 'fuelGuide').trim(),
    creditPaid: record['creditPaid'] === true,
    creditPaidAt:
      typeof record['creditPaidAt'] === 'string'
        ? (record['creditPaidAt'] as string)
        : null,
  }
}

const parseTrip = (value: unknown): Trip | null => {
  const record = asRecord(value)
  if (typeof record['id'] !== 'string') return null
  const loads = Array.isArray(record['fuelLoads'])
    ? record['fuelLoads']
        .map(parseLoad)
        .filter((load): load is FuelLoad => load !== null)
    : []
  const advances = Array.isArray(record['advances'])
    ? record['advances']
        .map((entry) => {
          const advance = asRecord(entry)
          if (typeof advance['id'] !== 'string') return null
          return {
            id: advance['id'],
            date: textOf(advance, 'date'),
            concept: textOf(advance, 'concept'),
            amount: numberOrNull(advance, 'amount'),
            category:
              advance['category'] === 'toll' ||
              advance['category'] === 'parts' ||
              advance['category'] === 'food' ||
              advance['category'] === 'fares' ||
              advance['category'] === 'fuel' ||
              advance['category'] === 'other'
                ? (advance['category'] as NonNullable<Trip['advances'][number]['category']>)
                : null,
          }
        })
        .filter((advance): advance is NonNullable<typeof advance> => advance !== null)
    : []
  const deliveryDate =
    typeof record['deliveryDate'] === 'string' && record['deliveryDate'] !== ''
      ? (record['deliveryDate'] as string)
      : null
  return {
    id: record['id'],
    finished: record['finished'] === true,
    updatedAt: textOf(record, 'updatedAt'),
    date: textOf(record, 'date'),
    deliveryDate,
    freightValue: numberOrNull(record, 'freightValue'),
    guide: textOf(record, 'guide'),
    origin: textOf(record, 'origin'),
    destination: textOf(record, 'destination'),
    product: textOf(record, 'product'),
    weight: numberOrNull(record, 'weight'),
    startOdometer: numberOrNull(record, 'startOdometer'),
    endOdometer: numberOrNull(record, 'endOdometer'),
    fuelLoads: loads,
    departure: textOf(record, 'departure'),
    arrival: textOf(record, 'arrival'),
    notes: textOf(record, 'notes'),
    advances,
    expenses: [],
  }
}

const parseExpense = (
  value: unknown,
  fallbackTripId: string,
): Expense | null => {
  const record = asRecord(value)
  if (typeof record['id'] !== 'string' || record['id'] === '') return null
  return {
    id: record['id'],
    tripId:
      typeof record['tripId'] === 'string' && record['tripId'] !== ''
        ? record['tripId']
        : fallbackTripId,
    date: textOf(record, 'date'),
    concept: textOf(record, 'concept'),
    amount: numberOrNull(record, 'amount'),
    category:
      record['category'] === 'toll' ||
      record['category'] === 'parts' ||
      record['category'] === 'food' ||
      record['category'] === 'fares' ||
      record['category'] === 'other' ||
      record['category'] === 'fuel'
        ? (record['category'] as Expense['category'])
        : 'other',
    needsReview: record['needsReview'] === true,
  }
}

const jsonResponse = (value: unknown, status = 200): Response =>
  new Response(JSON.stringify(value), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })

const clone = <T>(value: T): T => structuredClone(value)

export type FakeApi = {
  fetchImpl: typeof fetch
  requests: RecordedRequest[]
  trips(): Trip[]
  expenses(): Expense[]
  trash(): TrashedTrip[]
  setTrips(value: Trip[]): void
  setExpenses(value: Expense[]): void
  setTrash(value: TrashedTrip[]): void
}

export function createFakeApi(options: FakeApiOptions = {}): FakeApi {
  let trips = clone(options.trips ?? [])
  let expenses = clone(options.expenses ?? [])
  let trash = clone(options.trash ?? [])
  const requests: RecordedRequest[] = []

  const fetchImpl = (async (
    input: RequestInfo | URL,
    init: RequestInit = {},
  ): Promise<Response> => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    const path = new URL(url, 'https://app.test').pathname
    const method = (init.method ?? 'GET').toUpperCase()
    let body: unknown = undefined
    if (typeof init.body === 'string' && init.body !== '') {
      try {
        body = JSON.parse(init.body)
      } catch {
        body = init.body
      }
    }
    const headers = new Headers(init.headers)
    requests.push({ url, path, method, headers, body })

    if (method === 'GET' && path === '/trips') {
      return jsonResponse(clone(trips))
    }
    if (method === 'GET' && path === '/trips/trash') {
      return jsonResponse(clone(trash))
    }
    if (method === 'GET' && path === '/expenses') {
      return jsonResponse(clone(expenses))
    }
    if (method === 'POST' && path === '/trips') {
      const parsed = parseTrip(body)
      if (parsed === null) return jsonResponse({ error: { message: 'Invalid trip' } }, 400)
      const existing = trips.find((trip) => trip.id === parsed.id)
      if (existing !== undefined) {
        return jsonResponse(clone(existing), 200)
      }
      const created: Trip = { ...parsed, finished: false }
      trips = [...trips, created]
      return jsonResponse(clone(created), 201)
    }
    const tripExpensesMatch = /^\/trips\/([^/]+)\/expenses$/.exec(path)
    if (method === 'PUT' && tripExpensesMatch !== null) {
      const tripId = decodeURIComponent(tripExpensesMatch[1] ?? '')
      if (!trips.some((trip) => trip.id === tripId)) {
        return jsonResponse({ error: { message: 'Trip not found' } }, 404)
      }
      if (trips.find((trip) => trip.id === tripId)?.finished === true) {
        return jsonResponse({ error: { message: 'Trip is finished' } }, 409)
      }
      const incoming = Array.isArray(asRecord(body)['expenses'])
        ? (asRecord(body)['expenses'] as unknown[])
            .map((entry) => parseExpense(entry, tripId))
            .filter((expense): expense is Expense => expense !== null)
        : []
      expenses = [
        ...expenses.filter((expense) => expense.tripId !== tripId),
        ...incoming.map((expense) => ({ ...expense, tripId })),
      ]
      return jsonResponse(clone(expenses))
    }
    const creditMatch =
      /^\/trips\/([^/]+)\/fuel-loads\/([^/]+)\/credit$/.exec(path)
    if (method === 'PUT' && creditMatch !== null) {
      const tripId = decodeURIComponent(creditMatch[1] ?? '')
      const loadId = decodeURIComponent(creditMatch[2] ?? '')
      const index = trips.findIndex((trip) => trip.id === tripId)
      if (index < 0) return jsonResponse({ error: { message: 'Trip not found' } }, 404)
      const trip = trips[index] as Trip
      const loadIndex = trip.fuelLoads.findIndex((load) => load.id === loadId)
      if (loadIndex < 0) {
        return jsonResponse({ error: { message: 'Fuel load not found' } }, 404)
      }
      const load = trip.fuelLoads[loadIndex] as FuelLoad
      if (load.paymentMethod !== 'shell' && load.paymentMethod !== 'copec') {
        return jsonResponse({ error: { message: 'Fuel load is not credit' } }, 400)
      }
      const data = asRecord(body)
      const paid = data['paid'] === true
      const paidAt =
        paid
          ? load.creditPaid && load.creditPaidAt !== null
            ? load.creditPaidAt
            : typeof data['paidAt'] === 'string'
              ? (data['paidAt'] as string)
              : null
          : null
      const updated: Trip = {
        ...trip,
        fuelLoads: trip.fuelLoads.map((candidate, candidateIndex) =>
          candidateIndex === loadIndex
            ? { ...candidate, creditPaid: paid, creditPaidAt: paidAt }
            : candidate,
        ),
      }
      trips = trips.map((candidate, candidateIndex) =>
        candidateIndex === index ? updated : candidate,
      )
      return jsonResponse(clone(updated))
    }
    const finishedMatch = /^\/trips\/([^/]+)\/finished$/.exec(path)
    if (method === 'PUT' && finishedMatch !== null) {
      const tripId = decodeURIComponent(finishedMatch[1] ?? '')
      const index = trips.findIndex((trip) => trip.id === tripId)
      if (index < 0) return jsonResponse({ error: { message: 'Trip not found' } }, 404)
      const trip = trips[index] as Trip
      const finished = asRecord(body)['finished'] === true
      const updated = { ...trip, finished }
      trips = trips.map((candidate, candidateIndex) =>
        candidateIndex === index ? updated : candidate,
      )
      return jsonResponse(clone(updated))
    }
    const restoreMatch = /^\/trips\/([^/]+)\/restore$/.exec(path)
    if (method === 'POST' && restoreMatch !== null) {
      const tripId = decodeURIComponent(restoreMatch[1] ?? '')
      const trashed = trash.find((trip) => trip.id === tripId)
      if (trashed === undefined) {
        return jsonResponse({ error: { message: 'Trip not found' } }, 404)
      }
      const { deletedAt: _deletedAt, expenses: trashedExpenses, ...rest } = trashed
      const restored: Trip = { ...rest, expenses: [] }
      trash = trash.filter((trip) => trip.id !== tripId)
      trips = [...trips, restored]
      const existingIds = new Set(expenses.map((expense) => expense.id))
      expenses = [
        ...expenses,
        ...trashedExpenses.filter((expense) => !existingIds.has(expense.id)),
      ]
      return jsonResponse(clone(restored))
    }
    const permanentMatch = /^\/trips\/([^/]+)\/permanent$/.exec(path)
    if (method === 'DELETE' && permanentMatch !== null) {
      const tripId = decodeURIComponent(permanentMatch[1] ?? '')
      if (!trash.some((trip) => trip.id === tripId)) {
        return jsonResponse({ error: { message: 'Trip is not in trash' } }, 404)
      }
      trash = trash.filter((trip) => trip.id !== tripId)
      expenses = expenses.filter((expense) => expense.tripId !== tripId)
      return new Response(null, { status: 204 })
    }
    const tripMatch = /^\/trips\/([^/]+)$/.exec(path)
    if (tripMatch !== null) {
      const tripId = decodeURIComponent(tripMatch[1] ?? '')
      if (method === 'GET') {
        const trip = trips.find((candidate) => candidate.id === tripId)
        return trip === undefined
          ? jsonResponse({ error: { message: 'Trip not found' } }, 404)
          : jsonResponse(clone(trip))
      }
      if (method === 'DELETE') {
        const trip = trips.find((candidate) => candidate.id === tripId)
        if (trip === undefined) {
          return jsonResponse({ error: { message: 'Trip not found' } }, 404)
        }
        const deletedAt = new Date().toISOString()
        const tripExpenses = expenses.filter((expense) => expense.tripId === tripId)
        trash = [
          { ...trip, deletedAt, expenses: tripExpenses },
          ...trash.filter((candidate) => candidate.id !== tripId),
        ]
        trips = trips.filter((candidate) => candidate.id !== tripId)
        expenses = expenses.filter((expense) => expense.tripId !== tripId)
        return new Response(null, { status: 204 })
      }
      if (method === 'PUT') {
        const index = trips.findIndex((candidate) => candidate.id === tripId)
        if (index < 0) {
          return jsonResponse({ error: { message: 'Trip not found' } }, 404)
        }
        const existing = trips[index] as Trip
        if (existing.finished) {
          return jsonResponse({ error: { message: 'Trip is finished' } }, 409)
        }
        const parsed = parseTrip({ ...asRecord(body), id: tripId })
        if (parsed === null) {
          return jsonResponse({ error: { message: 'Invalid trip' } }, 400)
        }
        const updated: Trip = { ...parsed, finished: existing.finished }
        trips = trips.map((candidate, candidateIndex) =>
          candidateIndex === index ? updated : candidate,
        )
        return jsonResponse(clone(updated))
      }
    }
    if (method === 'PUT' && path === '/expenses') {
      const data = asRecord(body)
      const removed = new Set(
        Array.isArray(data['removed'])
          ? (data['removed'] as unknown[]).filter(
              (id): id is string => typeof id === 'string',
            )
          : [],
      )
      let next = expenses.filter((expense) => !removed.has(expense.id))
      const incoming = Array.isArray(data['expenses'])
        ? (data['expenses'] as unknown[])
            .map((entry) => parseExpense(entry, ''))
            .filter((expense): expense is Expense => expense !== null)
        : []
      for (const expense of incoming) {
        const index = next.findIndex((candidate) => candidate.id === expense.id)
        if (index >= 0) next[index] = expense
        else next = [...next, expense]
      }
      expenses = next
      return jsonResponse(clone(expenses))
    }
    return jsonResponse({ error: { message: `Unhandled ${method} ${path}` } }, 404)
  }) as typeof fetch

  return {
    fetchImpl,
    requests,
    trips: () => clone(trips),
    expenses: () => clone(expenses),
    trash: () => clone(trash),
    setTrips: (value) => {
      trips = clone(value)
    },
    setExpenses: (value) => {
      expenses = clone(value)
    },
    setTrash: (value) => {
      trash = clone(value)
    },
  }
}

export const authUser = (overrides: Partial<OfflineUser> = {}): OfflineUser => ({
  id: 'user-a',
  name: 'Conductora A',
  email: 'a@example.test',
  role: 'driver',
  emailVerified: true,
  ...overrides,
})
