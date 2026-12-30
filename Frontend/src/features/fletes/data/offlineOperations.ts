import type { OfflineWrite, OutboxOperationKind } from '../../../shared/offline/types'
import {
  advanceCategoryErrorOf,
  advanceConceptForSaveOf,
  isContentfulAdvance,
  normalizeAdvanceCategory,
  otherAdvanceDescriptionErrorOf,
  type Advance,
} from '../domain/advance'
import {
  expenseCategoryErrorOf,
  expenseCategoryForSaveOf,
  expenseCategoryPlaceholder,
  expenseConceptForSaveOf,
  isContentfulExpense,
  normalizeExpenseCategory,
  otherExpenseDescriptionErrorOf,
  type Expense,
} from '../domain/expense'
import {
  duplicateFuelGuideLoadIdsOf,
  hasDuplicateFuelGuides,
  hasFuelPaymentMethod,
  isContentfulFuelLoad,
  isValidFuelDate,
  isValidFuelGuide,
  normalizeFuelPaymentMethod,
  type FuelLoad,
} from '../domain/fuelLoad'
import { hasFreightValue } from '../domain/freightProfit'
import { hasDeliveryDate } from '../domain/tripAlerts'
import type { TrashedTrip, Trip } from '../domain/trip'
import {
  actionMessages,
  lockedActionError,
  lockedTripActionError,
  offlineActionError,
} from './actionErrors'

export const offlineSnapshotKeys = {
  trips: 'trips',
  expenses: 'expenses',
  trash: 'trash',
  tripDetail: (id: string) => `trip:${id}`,
} as const

export type TripDetailSnapshot = { trip: Trip | null }

export type LocalOperationInput = {
  kind: OutboxOperationKind
  entityId: string
  payload: unknown
  sections: ReadonlyMap<string, unknown>
  now: number
}

export type LocalOperationPlan = {
  writes: OfflineWrite[]
  baseState: unknown
  expectedAfterState: unknown
  result: unknown
  payload: unknown
  /** Snapshot de papelera usado por las operaciones que la tocan (para caché/conflictos). */
  trashed?: TrashedTrip
}

const duplicateFuelGuideMessage =
  'Guía duplicada: los números de guía no pueden repetirse dentro del mismo flete.'

const asRecord = (value: unknown): Record<string, unknown> => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return {}
  return value as Record<string, unknown>
}

const getSection = <T>(
  sections: ReadonlyMap<string, unknown>,
  key: string,
): T | undefined => {
  const value = sections.get(key)
  return value === undefined ? undefined : (value as T)
}

export const readTripsSnapshot = (
  sections: ReadonlyMap<string, unknown>,
): Trip[] | undefined => getSection<Trip[]>(sections, offlineSnapshotKeys.trips)

export const readExpensesSnapshot = (
  sections: ReadonlyMap<string, unknown>,
): Expense[] | undefined => getSection<Expense[]>(sections, offlineSnapshotKeys.expenses)

export const readTrashSnapshot = (
  sections: ReadonlyMap<string, unknown>,
): TrashedTrip[] | undefined => getSection<TrashedTrip[]>(sections, offlineSnapshotKeys.trash)

export const readTripDetailSnapshot = (
  sections: ReadonlyMap<string, unknown>,
  tripId: string,
): TripDetailSnapshot | undefined =>
  getSection<TripDetailSnapshot>(sections, offlineSnapshotKeys.tripDetail(tripId))

export function findLocalTrip(
  sections: ReadonlyMap<string, unknown>,
  tripId: string,
): Trip | null {
  const detail = readTripDetailSnapshot(sections, tripId)
  if (detail !== undefined && detail.trip !== null) return detail.trip
  const inList = readTripsSnapshot(sections)?.find((trip) => trip.id === tripId)
  return inList ?? null
}

function findLocalTrashedTrip(
  sections: ReadonlyMap<string, unknown>,
  tripId: string,
): TrashedTrip | null {
  return readTrashSnapshot(sections)?.find((trip) => trip.id === tripId) ?? null
}

export function normalizeTripForOffline(trip: Trip): Trip {
  return {
    ...trip,
    expenses: [],
    fuelLoads: (trip.fuelLoads ?? [])
      .filter(isContentfulFuelLoad)
      .map((load) => ({
        ...load,
        paymentMethod: normalizeFuelPaymentMethod(load.paymentMethod),
        fuelDate: load.fuelDate ?? '',
        fuelGuide: (load.fuelGuide ?? '').trim(),
        creditPaid: load.creditPaid === true,
        creditPaidAt: load.creditPaidAt ?? null,
      })),
    advances: (trip.advances ?? [])
      .filter(isContentfulAdvance)
      .map((advance) => ({
        ...advance,
        concept: advanceConceptForSaveOf(advance),
        category: normalizeAdvanceCategory(advance.category),
      })),
  }
}

export function normalizeTrashedTripForOffline(trashed: TrashedTrip): TrashedTrip {
  const normalized = normalizeTripForOffline(trashed)
  return {
    ...normalized,
    deletedAt: trashed.deletedAt,
    expenses: normalizeExpensesForOffline(trashed.expenses ?? [], trashed.id),
  }
}

const normalizeExpenseCategoryForOffline = (value: unknown): Expense['category'] => {
  if (value === null) return null
  if (value === '' || value === expenseCategoryPlaceholder) return null
  return (
    expenseCategoryForSaveOf({ category: value as Expense['category'] }) ??
    normalizeExpenseCategory(value)
  )
}

export function normalizeExpenseForOffline(
  expense: Expense,
  tripId?: string,
): Expense {
  return {
    ...expense,
    tripId: tripId ?? expense.tripId,
    category: normalizeExpenseCategoryForOffline(expense.category),
    concept: expenseConceptForSaveOf(expense),
  }
}

export function normalizeExpensesForOffline(
  expenses: readonly Expense[],
  tripId?: string,
): Expense[] {
  return expenses
    .map((expense) => normalizeExpenseForOffline(expense, tripId))
    .filter(isContentfulExpense)
}

function validateExpenseDescription(expenses: readonly Expense[]): void {
  for (const expense of expenses) {
    if (!isContentfulExpense(expense)) continue
    const message = otherExpenseDescriptionErrorOf(expense)
    if (message !== null) throw offlineActionError('invalid', message)
  }
}

function validateExpenseCategories(expenses: readonly Expense[]): void {
  for (const expense of expenses) {
    if (!isContentfulExpense(expense)) continue
    const message = expenseCategoryErrorOf(expense)
    if (message !== null) throw offlineActionError('invalid', message)
  }
}

function validateAdvances(advances: readonly Advance[]): void {
  for (const advance of advances) {
    if (!isContentfulAdvance(advance)) continue
    const categoryError = advanceCategoryErrorOf(advance)
    if (categoryError !== null) throw offlineActionError('invalid', categoryError)
    const descriptionError = otherAdvanceDescriptionErrorOf(advance)
    if (descriptionError !== null) throw offlineActionError('invalid', descriptionError)
  }
}

function validateTripSave(trip: Trip, now: number): void {
  validateAdvances(trip.advances)
  const loads = trip.fuelLoads.filter(isContentfulFuelLoad)
  for (const load of loads) {
    if (!hasFuelPaymentMethod(load)) {
      throw offlineActionError('invalid', actionMessages.finishTripMissingPaymentMethod)
    }
    if (!isValidFuelDate(load.fuelDate ?? '', new Date(now))) {
      const empty = (load.fuelDate ?? '').trim() === ''
      throw offlineActionError(
        'invalid',
        empty
          ? 'Falta completar la fecha de carga.'
          : 'Fecha inválida: la fecha de carga debe ser una fecha real y no futura.',
      )
    }
    if (!isValidFuelGuide(load.fuelGuide ?? '')) {
      const empty = (load.fuelGuide ?? '').trim() === ''
      throw offlineActionError(
        'invalid',
        empty
          ? 'Falta completar el número de guía.'
          : 'Máximo 40 caracteres: revisa el número de guía de la carga.',
      )
    }
  }
  if (hasDuplicateFuelGuides(loads)) {
    throw offlineActionError('invalid', duplicateFuelGuideMessage)
  }
}

function validateTripFinish(trip: Trip, now: number): void {
  if (!hasDeliveryDate(trip)) {
    throw offlineActionError('invalid', actionMessages.finishTripMissingDeliveryDate)
  }
  if (!hasFreightValue(trip.freightValue)) {
    throw offlineActionError('invalid', actionMessages.finishTripMissingFreightValue)
  }
  validateAdvances(trip.advances)
  const loads = trip.fuelLoads.filter(isContentfulFuelLoad)
  for (const load of loads) {
    if (!hasFuelPaymentMethod(load)) {
      throw offlineActionError('invalid', actionMessages.finishTripMissingPaymentMethod)
    }
  }
  const duplicateIds = new Set(duplicateFuelGuideLoadIdsOf(loads))
  for (const load of loads) {
    if (!isValidFuelDate(load.fuelDate ?? '', new Date(now))) {
      const empty = (load.fuelDate ?? '').trim() === ''
      throw offlineActionError(
        'invalid',
        empty
          ? 'Falta completar la fecha de carga de las cargas para terminar el flete.'
          : 'Fecha inválida: la fecha de carga debe ser una fecha real y no futura para terminar el flete.',
      )
    }
    if (!isValidFuelGuide(load.fuelGuide ?? '')) {
      const empty = (load.fuelGuide ?? '').trim() === ''
      throw offlineActionError(
        'invalid',
        empty
          ? 'Falta completar el número de guía de las cargas para terminar el flete.'
          : 'Máximo 40 caracteres: revisa el número de guía de las cargas para terminar el flete.',
      )
    }
    if (duplicateIds.has(load.id)) {
      throw offlineActionError('invalid', duplicateFuelGuideMessage)
    }
  }
}

export class SectionPlanBuilder {
  private readonly puts = new Map<string, unknown>()
  private readonly deletes = new Set<string>()

  put(key: string, value: unknown): void {
    this.deletes.delete(key)
    this.puts.set(key, value)
  }

  delete(key: string): void {
    this.puts.delete(key)
    this.deletes.add(key)
  }

  writes(): OfflineWrite[] {
    const result: OfflineWrite[] = []
    for (const [key, value] of this.puts) {
      result.push({ action: 'put', collection: 'sections', key, value })
    }
    for (const key of this.deletes) {
      result.push({ action: 'delete', collection: 'sections', key })
    }
    return result
  }
}

export function upsertTrip(
  builder: SectionPlanBuilder,
  sections: ReadonlyMap<string, unknown>,
  trip: Trip,
): void {
  const trips = readTripsSnapshot(sections) ?? []
  const exists = trips.some((candidate) => candidate.id === trip.id)
  const next = exists
    ? trips.map((candidate) => (candidate.id === trip.id ? trip : candidate))
    : [...trips, trip]
  builder.put(offlineSnapshotKeys.trips, next)
  builder.put(offlineSnapshotKeys.tripDetail(trip.id), { trip })
}

export function removeTripFromActive(
  builder: SectionPlanBuilder,
  sections: ReadonlyMap<string, unknown>,
  tripId: string,
): void {
  const trips = readTripsSnapshot(sections)
  if (trips !== undefined) {
    builder.put(
      offlineSnapshotKeys.trips,
      trips.filter((candidate) => candidate.id !== tripId),
    )
  }
  builder.delete(offlineSnapshotKeys.tripDetail(tripId))
}

export function stripTrashedTrip(trashed: TrashedTrip): {
  trip: Trip
  expenses: Expense[]
} {
  const { deletedAt: _deletedAt, expenses, ...rest } = trashed
  return {
    trip: { ...rest, expenses: [] },
    expenses: expenses.map((expense) => ({ ...expense, tripId: trashed.id })),
  }
}

export function planLocalOperation(input: LocalOperationInput): LocalOperationPlan {
  const { kind, entityId, payload, sections, now } = input
  const builder = new SectionPlanBuilder()
  const data = asRecord(payload)

  switch (kind) {
    case 'trip.create': {
      const trip = normalizeTripForOffline(data['trip'] as Trip)
      validateTripSave(trip, now)
      const baseState = findLocalTrip(sections, trip.id)
      upsertTrip(builder, sections, trip)
      return {
        writes: builder.writes(),
        baseState,
        expectedAfterState: trip,
        result: trip,
        payload: { ...data, trip },
      }
    }
    case 'trip.update': {
      const trip = normalizeTripForOffline(data['trip'] as Trip)
      const existing = findLocalTrip(sections, trip.id)
      if (existing?.finished === true) {
        throw offlineActionError('locked', lockedTripActionError().message)
      }
      validateTripSave(trip, now)
      upsertTrip(builder, sections, trip)
      return {
        writes: builder.writes(),
        baseState: existing,
        expectedAfterState: trip,
        result: trip,
        payload: { ...data, trip },
      }
    }
    case 'trip.finish': {
      const existing = findLocalTrip(sections, entityId)
      if (existing === null) {
        throw offlineActionError('invalid', actionMessages.finishTrip)
      }
      if (existing.finished) {
        return {
          writes: [],
          baseState: existing,
          expectedAfterState: existing,
          result: existing,
          payload: {},
        }
      }
      validateTripFinish(existing, now)
      const updated: Trip = { ...existing, finished: true }
      upsertTrip(builder, sections, updated)
      return {
        writes: builder.writes(),
        baseState: existing,
        expectedAfterState: updated,
        result: updated,
        payload: { finished: true },
      }
    }
    case 'trip.reopen': {
      const existing = findLocalTrip(sections, entityId)
      if (existing === null) {
        throw offlineActionError('invalid', actionMessages.reopenTrip)
      }
      if (!existing.finished) {
        return {
          writes: [],
          baseState: existing,
          expectedAfterState: existing,
          result: existing,
          payload: {},
        }
      }
      const updated: Trip = { ...existing, finished: false }
      upsertTrip(builder, sections, updated)
      return {
        writes: builder.writes(),
        baseState: existing,
        expectedAfterState: updated,
        result: updated,
        payload: { finished: false },
      }
    }
    case 'credit.paid': {
      const tripId = typeof data['tripId'] === 'string' ? data['tripId'] : entityId
      const loadId = typeof data['loadId'] === 'string' ? data['loadId'] : ''
      const paid = data['paid'] === true
      const paidAtValue =
        typeof data['paidAt'] === 'string' && data['paidAt'] !== ''
          ? data['paidAt']
          : null
      const existing = findLocalTrip(sections, tripId)
      if (existing === null) {
        throw offlineActionError('invalid', actionMessages.setCreditPaid)
      }
      const loadIndex = existing.fuelLoads.findIndex((load) => load.id === loadId)
      if (loadIndex < 0) {
        throw offlineActionError('invalid', actionMessages.setCreditPaid)
      }
      const load = existing.fuelLoads[loadIndex] as FuelLoad
      if (load.paymentMethod !== 'shell' && load.paymentMethod !== 'copec') {
        throw offlineActionError(
          'invalid',
          'Solo las cargas con método Shell (crédito) o Copec (crédito) pueden marcarse como pagadas.',
        )
      }
      const nextPaidAt = paid
        ? load.creditPaid && load.creditPaidAt !== null
          ? load.creditPaidAt
          : paidAtValue ?? new Date(now).toISOString()
        : null
      const nextLoads = existing.fuelLoads.map((candidate, index) =>
        index === loadIndex
          ? { ...candidate, creditPaid: paid, creditPaidAt: nextPaidAt }
          : candidate,
      )
      const updated: Trip = { ...existing, fuelLoads: nextLoads }
      upsertTrip(builder, sections, updated)
      const operationPayload = {
        ...data,
        tripId,
        loadId,
        paid,
        paidAt: paid ? nextPaidAt : null,
      }
      return {
        writes: builder.writes(),
        baseState: existing,
        expectedAfterState: updated,
        result: updated,
        payload: operationPayload,
      }
    }
    case 'trip-expenses.replace': {
      const tripId = entityId
      const trip = findLocalTrip(sections, tripId)
      if (trip?.finished === true) {
        throw offlineActionError('locked', lockedTripActionError().message)
      }
      const incoming = Array.isArray(data['expenses'])
        ? normalizeExpensesForOffline(data['expenses'] as Expense[], tripId)
        : []
      validateExpenseCategories(incoming)
      validateExpenseDescription(incoming)
      const current = readExpensesSnapshot(sections) ?? []
      const beforeTrip = current.filter((expense) => expense.tripId === tripId)
      const next = [
        ...current.filter((expense) => expense.tripId !== tripId),
        ...incoming,
      ]
      builder.put(offlineSnapshotKeys.expenses, next)
      return {
        writes: builder.writes(),
        baseState: beforeTrip,
        expectedAfterState: incoming,
        result: incoming,
        payload: { expenses: incoming },
      }
    }
    case 'expense.replaceAll': {
      const removed = Array.isArray(data['removed'])
        ? (data['removed'] as unknown[]).filter(
            (id): id is string => typeof id === 'string',
          )
        : []
      const removedSet = new Set(removed)
      const changed = Array.isArray(data['changed'])
        ? normalizeExpensesForOffline(data['changed'] as Expense[])
        : []
      validateExpenseCategories(changed)
      validateExpenseDescription(changed)
      const current = readExpensesSnapshot(sections) ?? []
      const trips = readTripsSnapshot(sections) ?? []
      const affectedTripIds = new Set<string>(
        Array.isArray(data['tripIds'])
          ? (data['tripIds'] as unknown[]).filter(
              (id): id is string => typeof id === 'string',
            )
          : [],
      )
      for (const expense of changed) {
        affectedTripIds.add(expense.tripId)
        const trip = trips.find((candidate) => candidate.id === expense.tripId)
        if (trip?.finished === true) {
          throw offlineActionError('locked', lockedActionError().message)
        }
      }
      for (const existing of current) {
        if (removedSet.has(existing.id)) {
          affectedTripIds.add(existing.tripId)
          const trip = trips.find((candidate) => candidate.id === existing.tripId)
          if (trip?.finished === true) {
            throw offlineActionError('locked', lockedActionError().message)
          }
        }
      }
      const next = current.filter((expense) => !removedSet.has(expense.id))
      for (const expense of changed) {
        const index = next.findIndex((candidate) => candidate.id === expense.id)
        if (index >= 0) next[index] = expense
        else next.push(expense)
      }
      builder.put(offlineSnapshotKeys.expenses, next)
      return {
        writes: builder.writes(),
        baseState: current,
        expectedAfterState: next,
        result: next,
        payload: {
          changed,
          removed,
          tripIds: [...affectedTripIds],
        },
      }
    }
    case 'trip.trash': {
      const tripId = entityId
      const existingTrash = findLocalTrashedTrip(sections, tripId)
      const active = findLocalTrip(sections, tripId)
      if (active === null) {
        if (existingTrash !== null) {
          return {
            writes: [],
            baseState: null,
            expectedAfterState: null,
            result: undefined,
            payload: { ...data, trashed: existingTrash },
            trashed: existingTrash,
          }
        }
        throw offlineActionError('invalid', actionMessages.deleteTrip)
      }
      const deletedAt =
        typeof data['deletedAt'] === 'string' && data['deletedAt'] !== ''
          ? data['deletedAt']
          : new Date(now).toISOString()
      const currentExpenses = readExpensesSnapshot(sections) ?? []
      const tripExpenses = currentExpenses.filter(
        (expense) => expense.tripId === tripId,
      )
      const trashed: TrashedTrip = {
        ...active,
        deletedAt,
        expenses: tripExpenses,
      }
      const currentTrash = readTrashSnapshot(sections) ?? []
      builder.put(offlineSnapshotKeys.trash, [
        trashed,
        ...currentTrash.filter((trip) => trip.id !== tripId),
      ])
      if (readTripsSnapshot(sections) !== undefined) {
        removeTripFromActive(builder, sections, tripId)
      } else {
        builder.delete(offlineSnapshotKeys.tripDetail(tripId))
      }
      builder.put(
        offlineSnapshotKeys.expenses,
        currentExpenses.filter((expense) => expense.tripId !== tripId),
      )
      return {
        writes: builder.writes(),
        baseState: active,
        expectedAfterState: null,
        result: undefined,
        payload: { ...data, deletedAt, trashed },
        trashed,
      }
    }
    case 'trip.restore': {
      const tripId = entityId
      const trashedFromPayload = data['trashed'] as TrashedTrip | undefined
      const trashed =
        trashedFromPayload ?? findLocalTrashedTrip(sections, tripId) ?? undefined
      const active = findLocalTrip(sections, tripId)
      if (trashed === undefined) {
        if (active !== null) {
          return {
            writes: [],
            baseState: null,
            expectedAfterState: active,
            result: active,
            payload: { trashed: null },
          }
        }
        throw offlineActionError('invalid', actionMessages.restoreTrip)
      }
      const restoredParts = stripTrashedTrip(trashed)
      const currentTrash = readTrashSnapshot(sections) ?? []
      builder.put(
        offlineSnapshotKeys.trash,
        currentTrash.filter((trip) => trip.id !== tripId),
      )
      upsertTrip(builder, sections, restoredParts.trip)
      const currentExpenses = readExpensesSnapshot(sections) ?? []
      const activeWithoutTrip = currentExpenses.filter(
        (expense) => expense.tripId !== tripId,
      )
      const existingIds = new Set(activeWithoutTrip.map((expense) => expense.id))
      const additions = restoredParts.expenses.filter(
        (expense) => !existingIds.has(expense.id),
      )
      builder.put(offlineSnapshotKeys.expenses, [
        ...activeWithoutTrip,
        ...additions,
      ])
      return {
        writes: builder.writes(),
        baseState: null,
        expectedAfterState: restoredParts.trip,
        result: restoredParts.trip,
        payload: { ...data, trashed },
        trashed,
      }
    }
    case 'trip.purge': {
      const tripId = entityId
      const trashed = findLocalTrashedTrip(sections, tripId) ?? undefined
      if (readTrashSnapshot(sections) !== undefined) {
        builder.put(
          offlineSnapshotKeys.trash,
          (readTrashSnapshot(sections) ?? []).filter((trip) => trip.id !== tripId),
        )
      }
      if (readTripsSnapshot(sections) !== undefined) {
        removeTripFromActive(builder, sections, tripId)
      } else {
        builder.delete(offlineSnapshotKeys.tripDetail(tripId))
      }
      if (readExpensesSnapshot(sections) !== undefined) {
        builder.put(
          offlineSnapshotKeys.expenses,
          (readExpensesSnapshot(sections) ?? []).filter(
            (expense) => expense.tripId !== tripId,
          ),
        )
      }
      return {
        writes: builder.writes(),
        baseState: trashed ?? null,
        expectedAfterState: null,
        result: undefined,
        payload: { ...data, trashed: trashed ?? null },
        ...(trashed !== undefined ? { trashed } : {}),
      }
    }
  }
}
