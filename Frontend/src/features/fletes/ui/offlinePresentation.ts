import type {
  OfflineConflict,
  OfflineConnectionSnapshot,
  OutboxOperation,
  OutboxOperationKind,
} from '../../../shared/offline'
import { formatDecimal, formatMoney, formatWeight } from '../../../shared/lib/number'
import { expenseCategoryPlaceholder } from '../domain/expense'
import { expenseCategoryLabels } from '../domain/expenseCategories'

export type OfflineBannerKind =
  | 'offline'
  | 'server'
  | 'conflict'
  | 'syncing'
  | 'pending'

export type OfflineBannerTone = 'amber' | 'red' | 'blue'

export type OfflineBannerModel = {
  kind: OfflineBannerKind
  tone: OfflineBannerTone
  title: string
  description: string
  pendingText: string | null
  conflictText: string | null
  pendingCount: number
  conflictCount: number
  syncing: boolean
  showRetry: boolean
  showSyncNow: boolean
  showConflictAction: boolean
}

export type OfflineBannerInput = {
  connection: Pick<OfflineConnectionSnapshot, 'status' | 'syncing'>
  pendingCount: number
  conflictCount: number
}

export const pendingSyncBadgeLabel = 'Pendiente de sincronizar'

const normalizeCount = (value: number): number =>
  Number.isFinite(value) ? Math.max(0, Math.trunc(value)) : 0

/** Copia exacta del contador de cambios locales pendientes de sincronizar. */
export function pendingChangesTextOf(count: number): string {
  const normalized = normalizeCount(count)
  return `${normalized} ${
    normalized === 1 ? 'cambio pendiente' : 'cambios pendientes'
  } de sincronizar`
}

export function conflictCountTextOf(count: number): string {
  const normalized = normalizeCount(count)
  return normalized === 1
    ? '1 conflicto de sincronización sin resolver. La cola está en pausa.'
    : `${normalized} conflictos de sincronización sin resolver. La cola está en pausa.`
}

/**
 * Estado visible de la barra superior de conexión/sincronización. Devuelve `null` cuando la
 * app está en línea, sin cambios pendientes, sin conflictos y sin una sincronización en curso.
 */
export function offlineBannerModelOf(
  input: OfflineBannerInput,
): OfflineBannerModel | null {
  const pendingCount = normalizeCount(input.pendingCount)
  const conflictCount = normalizeCount(input.conflictCount)
  const pendingText = pendingCount > 0 ? pendingChangesTextOf(pendingCount) : null
  const conflictText =
    conflictCount > 0 ? conflictCountTextOf(conflictCount) : null

  if (input.connection.status === 'offline') {
    return {
      kind: 'offline',
      tone: 'amber',
      title: 'Sin conexión a internet',
      description:
        'Sin internet no podrás iniciar sesión ni recuperar tu contraseña; si ya tenías sesión, tus cambios se sincronizarán al volver.',
      pendingText,
      conflictText,
      pendingCount,
      conflictCount,
      syncing: false,
      showRetry: true,
      showSyncNow: false,
      showConflictAction: conflictCount > 0,
    }
  }

  if (input.connection.status === 'server_unavailable') {
    return {
      kind: 'server',
      tone: 'red',
      title: 'Problemas con el servidor de la app',
      description:
        'El servidor de la app no responde. Iniciar sesión requiere conexión; tus cambios locales quedan guardados y puedes reintentar.',
      pendingText,
      conflictText,
      pendingCount,
      conflictCount,
      syncing: false,
      showRetry: true,
      showSyncNow: false,
      showConflictAction: conflictCount > 0,
    }
  }

  if (conflictCount > 0) {
    return {
      kind: 'conflict',
      tone: 'amber',
      title: 'Sincronización en pausa',
      description:
        conflictText ??
        'Hay cambios que necesitan tu decisión antes de continuar.',
      pendingText,
      conflictText,
      pendingCount,
      conflictCount,
      syncing: false,
      showRetry: false,
      showSyncNow: false,
      showConflictAction: true,
    }
  }

  if (input.connection.syncing) {
    return {
      kind: 'syncing',
      tone: 'blue',
      title: 'Sincronizando cambios',
      description:
        pendingText !== null
          ? `Enviando ${pendingText}.`
          : 'Comprobando cambios pendientes.',
      pendingText,
      conflictText,
      pendingCount,
      conflictCount,
      syncing: true,
      showRetry: false,
      showSyncNow: false,
      showConflictAction: false,
    }
  }

  if (pendingCount > 0) {
    return {
      kind: 'pending',
      tone: 'blue',
      title: pendingText ?? pendingChangesTextOf(pendingCount),
      description: 'Se sincronizarán automáticamente en cuanto sea posible.',
      pendingText,
      conflictText,
      pendingCount,
      conflictCount,
      syncing: false,
      showRetry: false,
      showSyncNow: true,
      showConflictAction: false,
    }
  }

  return null
}

export type ConflictResolutionAction = 'retry' | 'discard-local' | 'reload-server'

export const conflictActionLabels: Record<ConflictResolutionAction, string> = {
  retry: 'Reintentar',
  'discard-local': 'Descartar local',
  'reload-server': 'Recargar servidor',
}

export const conflictActionDescriptions: Record<ConflictResolutionAction, string> = {
  retry:
    'Vuelve a intentar tu cambio local sobre la versión más reciente del servidor.',
  'discard-local':
    'Descarta tu cambio local y conserva el estado del servidor que provocó el conflicto.',
  'reload-server':
    'Recarga los datos más recientes del servidor y descarta tu cambio local.',
}

export type ConflictFieldDifference = {
  label: string
  local: string
  server: string
}

export type OfflineConflictPresentation = {
  counterText: string
  operationLabel: string
  entityName: string
  reasonText: string
  localHeading: string
  serverHeading: string
  localSummary: string
  serverSummary: string
  differences: ConflictFieldDifference[]
  detail: string | null
}

const operationLabels: Record<OutboxOperationKind, string> = {
  'trip.create': 'Crear flete',
  'trip.update': 'Editar flete',
  'trip.finish': 'Terminar flete',
  'trip.reopen': 'Reabrir flete',
  'trip-expenses.replace': 'Actualizar gastos del flete',
  'expense.replaceAll': 'Actualizar gastos',
  'trip.trash': 'Enviar flete a la papelera',
  'trip.restore': 'Restaurar flete',
  'trip.purge': 'Eliminar flete definitivamente',
  'credit.paid': 'Cambiar estado de pago del crédito',
}

const reasonTexts: Record<OfflineConflict['reason'], string> = {
  'base-mismatch':
    'Los datos cambiaron en el servidor después de tu último cambio local.',
  'http-409':
    'El servidor rechazó el cambio porque el registro cambió mientras estabas sin conexión.',
  'server-conflict': 'El servidor informó un conflicto con este cambio.',
}

const asRecord = (value: unknown): Record<string, unknown> | null => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return null
  }
  return value as Record<string, unknown>
}

const isTripLike = (value: unknown): value is Record<string, unknown> => {
  const record = asRecord(value)
  if (record === null) return false
  return (
    typeof record.id === 'string' &&
    (Array.isArray(record.fuelLoads) || typeof record.finished === 'boolean')
  )
}

const asRecordArray = (value: unknown): Record<string, unknown>[] | null => {
  if (!Array.isArray(value)) return null
  const records: Record<string, unknown>[] = []
  for (const item of value) {
    const record = asRecord(item)
    if (record === null) return null
    records.push(record)
  }
  return records
}

const asExpenseArray = (value: unknown): Record<string, unknown>[] | null => {
  const records = asRecordArray(value)
  if (records === null) return null
  for (const record of records) {
    if (typeof record.id !== 'string') return null
  }
  return records
}

const textOf = (value: unknown): string =>
  typeof value === 'string' ? value.trim() : ''

const displayText = (value: unknown): string => {
  const text = textOf(value)
  return text === '' ? 'Sin completar' : text
}

const displayDate = (value: unknown): string => {
  const text = textOf(value)
  return text === '' ? 'Sin fecha' : text
}

const finiteNumber = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null

const displayMoney = (value: unknown): string => {
  const number = finiteNumber(value)
  return number === null ? 'Sin completar' : formatMoney(number)
}

const displayWeight = (value: unknown): string => {
  const number = finiteNumber(value)
  return number === null ? 'Sin completar' : formatWeight(number)
}

const displayDecimal = (value: unknown): string => {
  const number = finiteNumber(value)
  return number === null ? 'Sin completar' : formatDecimal(number)
}

const displayFinished = (value: unknown): string => {
  if (typeof value !== 'boolean') return 'Sin completar'
  return value ? 'Terminado' : 'Sin terminar'
}

const routeOfTrip = (trip: Record<string, unknown>): string => {
  const origin = textOf(trip.origin)
  const destination = textOf(trip.destination)
  if (origin !== '' && destination !== '') return `${origin} → ${destination}`
  if (origin !== '') return origin
  return destination
}

const summarizeTrip = (trip: Record<string, unknown>): string => {
  const parts: string[] = []
  if (textOf(trip.deletedAt) !== '') parts.push('En la papelera')
  const route = routeOfTrip(trip)
  if (route !== '') parts.push(route)
  const date = textOf(trip.date)
  if (date !== '') parts.push(`Fecha ${date}`)
  const deliveryDate = textOf(trip.deliveryDate)
  if (deliveryDate !== '') parts.push(`Entrega ${deliveryDate}`)
  if (typeof trip.finished === 'boolean') {
    parts.push(trip.finished ? 'Terminado' : 'Sin terminar')
  }
  return parts.length > 0 ? parts.join(' · ') : 'Flete sin datos'
}

const totalAmountOf = (items: readonly Record<string, unknown>[]): number =>
  items.reduce((sum, item) => sum + (finiteNumber(item.amount) ?? 0), 0)

const isRealCategoryValue = (value: unknown): boolean =>
  textOf(value) !== '' && textOf(value) !== expenseCategoryPlaceholder

const hasFuelLoadContent = (load: Record<string, unknown>): boolean =>
  textOf(load.fuelDate) !== '' ||
  textOf(load.fuelGuide) !== '' ||
  finiteNumber(load.odometer) !== null ||
  finiteNumber(load.liters) !== null ||
  finiteNumber(load.amount) !== null ||
  load.paymentMethod === 'cash' ||
  load.paymentMethod === 'shell' ||
  load.paymentMethod === 'copec'

const hasAdvanceContent = (advance: Record<string, unknown>): boolean =>
  textOf(advance.date) !== '' ||
  textOf(advance.concept) !== '' ||
  finiteNumber(advance.amount) !== null ||
  isRealCategoryValue(advance.category)

const hasExpenseContent = (expense: Record<string, unknown>): boolean =>
  textOf(expense.date) !== '' ||
  textOf(expense.concept) !== '' ||
  finiteNumber(expense.amount) !== null ||
  isRealCategoryValue(expense.category)

const summarizeExpenses = (expenses: readonly Record<string, unknown>[]): string => {
  const contentful = expenses.filter(hasExpenseContent)
  const count = contentful.length
  return `${count} ${count === 1 ? 'gasto' : 'gastos'} · ${formatMoney(
    totalAmountOf(contentful),
  )}`
}

const fuelLoadsOfTrip = (trip: Record<string, unknown> | null): Record<string, unknown>[] =>
  trip === null ? [] : (asRecordArray(trip.fuelLoads) ?? [])

const formatFuelLoads = (value: unknown): string => {
  const loads = (asRecordArray(value) ?? []).filter(hasFuelLoadContent)
  const count = loads.length
  const liters = loads.reduce((sum, load) => sum + (finiteNumber(load.liters) ?? 0), 0)
  const amount = totalAmountOf(loads)
  return `${count} ${count === 1 ? 'carga' : 'cargas'} · ${formatDecimal(
    liters,
  )} L · ${formatMoney(amount)}`
}

const formatAdvances = (value: unknown): string => {
  const advances = (asRecordArray(value) ?? []).filter(hasAdvanceContent)
  const count = advances.length
  return `${count} ${count === 1 ? 'abono' : 'abonos'} · ${formatMoney(
    totalAmountOf(advances),
  )}`
}

const expenseCategoryTextOf = (value: unknown): string => {
  const category = textOf(value)
  if (category === '' || category === expenseCategoryPlaceholder) return 'Gasto'
  if (category in expenseCategoryLabels) {
    return expenseCategoryLabels[
      category as keyof typeof expenseCategoryLabels
    ]
  }
  return category
}

const formatExpenseItem = (expense: Record<string, unknown>): string => {
  const category = expenseCategoryTextOf(expense.category)
  const concept = textOf(expense.concept)
  const name = concept === '' ? category : `${category} · ${concept}`
  const amount =
    finiteNumber(expense.amount) === null
      ? 'Sin monto'
      : formatMoney(finiteNumber(expense.amount) ?? 0)
  const date = displayDate(expense.date)
  return `${name} · ${amount} · ${date}`
}

const findFuelLoad = (
  trip: Record<string, unknown> | null,
  loadId: string,
): Record<string, unknown> | null => {
  if (trip === null || loadId === '') return null
  return (
    fuelLoadsOfTrip(trip).find((load) => textOf(load.id) === loadId) ?? null
  )
}

const creditPaidTextOf = (load: Record<string, unknown> | null): string => {
  if (load === null) return 'Sin datos'
  return load.creditPaid === true ? 'Pagado' : 'Pendiente'
}

const localStateOf = (operation: OutboxOperation): unknown => {
  if (operation.expectedAfterState !== null && operation.expectedAfterState !== undefined) {
    return operation.expectedAfterState
  }
  const payload = asRecord(operation.payload) ?? {}
  if (isTripLike(payload.trip)) return payload.trip
  if (Array.isArray(payload.expenses)) return payload.expenses
  if (Array.isArray(payload.changed)) return payload.changed
  if (operation.kind === 'trip.restore' && isTripLike(payload.trashed)) {
    return payload.trashed
  }
  return null
}

const localSummaryOf = (
  conflict: OfflineConflict,
  localState: unknown,
): string => {
  if (isTripLike(localState)) return summarizeTrip(localState)
  const expenses = asExpenseArray(localState)
  if (expenses !== null) return summarizeExpenses(expenses)
  const payload = asRecord(conflict.operation.payload) ?? {}
  if (conflict.operation.kind === 'trip.trash') {
    const trashed = payload.trashed
    return isTripLike(trashed)
      ? `En la papelera · ${summarizeTrip(trashed)}`
      : 'Flete enviado a la papelera'
  }
  if (conflict.operation.kind === 'trip.purge') {
    return 'Flete eliminado definitivamente'
  }
  return 'Sin datos locales'
}

const serverSummaryOf = (
  conflict: OfflineConflict,
  serverState: unknown,
): string => {
  if (isTripLike(serverState)) return summarizeTrip(serverState)
  const expenses = asExpenseArray(serverState)
  if (expenses !== null) return summarizeExpenses(expenses)
  if (serverState === null || serverState === undefined) {
    switch (conflict.operation.kind) {
      case 'trip.trash':
        return 'El flete no está en la papelera del servidor'
      case 'trip.purge':
        return 'El flete ya no existe en el servidor'
      case 'trip.create':
        return 'El flete no existe en el servidor'
      default:
        return 'El registro no existe en el servidor'
    }
  }
  return 'Estado del servidor'
}

const entityTripOf = (
  conflict: OfflineConflict,
  localState: unknown,
  serverState: unknown,
): Record<string, unknown> | null => {
  if (isTripLike(localState)) return localState
  if (isTripLike(serverState)) return serverState
  const payload = asRecord(conflict.operation.payload) ?? {}
  if (isTripLike(payload.trip)) return payload.trip
  if (isTripLike(payload.trashed)) return payload.trashed
  if (isTripLike(conflict.operation.baseState)) return conflict.operation.baseState
  return null
}

const entityNameOf = (
  conflict: OfflineConflict,
  trip: Record<string, unknown> | null,
): string => {
  const operation = conflict.operation
  const payload = asRecord(operation.payload) ?? {}
  const route = trip === null ? '' : routeOfTrip(trip)

  if (operation.kind === 'credit.paid') {
    const loadId = textOf(payload.loadId)
    const load = findFuelLoad(trip, loadId)
    const guide = textOf(load?.fuelGuide)
    const loadLabel =
      guide !== ''
        ? `carga ${guide}`
        : loadId !== ''
          ? `carga ${loadId}`
          : 'carga de crédito'
    return route !== '' ? `${route} · ${loadLabel}` : `Crédito del flete · ${loadLabel}`
  }

  if (route !== '') return route

  if (
    operation.kind === 'trip-expenses.replace' ||
    operation.kind === 'expense.replaceAll'
  ) {
    return 'Gastos del flete'
  }

  if (operation.kind.startsWith('trip.') || operation.kind.startsWith('trip-')) {
    return `Flete ${operation.entityId}`
  }

  return `Registro ${operation.entityId}`
}

const tripFieldSpecs: ReadonlyArray<{
  key: string
  label: string
  format: (value: unknown) => string
}> = [
  { key: 'origin', label: 'Origen', format: displayText },
  { key: 'destination', label: 'Destino', format: displayText },
  { key: 'product', label: 'Producto', format: displayText },
  { key: 'date', label: 'Fecha', format: displayDate },
  { key: 'deliveryDate', label: 'Fecha de entrega', format: displayDate },
  { key: 'guide', label: 'Guía', format: displayText },
  { key: 'freightValue', label: 'Valor del flete', format: displayMoney },
  { key: 'weight', label: 'Peso', format: displayWeight },
  { key: 'startOdometer', label: 'Odómetro inicial', format: displayDecimal },
  { key: 'endOdometer', label: 'Odómetro final', format: displayDecimal },
  { key: 'notes', label: 'Notas', format: displayText },
  { key: 'finished', label: 'Estado', format: displayFinished },
  { key: 'fuelLoads', label: 'Cargas de combustible', format: formatFuelLoads },
  { key: 'advances', label: 'Abonos', format: formatAdvances },
]

const pushDifference = (
  differences: ConflictFieldDifference[],
  label: string,
  local: string,
  server: string,
): void => {
  if (local !== server) differences.push({ label, local, server })
}

const appendTripDifferences = (
  differences: ConflictFieldDifference[],
  localTrip: Record<string, unknown>,
  serverTrip: Record<string, unknown>,
): void => {
  for (const spec of tripFieldSpecs) {
    pushDifference(
      differences,
      spec.label,
      spec.format(localTrip[spec.key]),
      spec.format(serverTrip[spec.key]),
    )
  }
}

const appendCreditDifference = (
  conflict: OfflineConflict,
  localTrip: Record<string, unknown> | null,
  serverTrip: Record<string, unknown> | null,
  differences: ConflictFieldDifference[],
): void => {
  if (conflict.operation.kind !== 'credit.paid') return
  const payload = asRecord(conflict.operation.payload) ?? {}
  const loadId = textOf(payload.loadId)
  const localLoad = findFuelLoad(localTrip, loadId)
  const serverLoad = findFuelLoad(serverTrip, loadId)
  const guide = textOf(localLoad?.fuelGuide) || textOf(serverLoad?.fuelGuide)
  const label = guide !== '' ? `Crédito (${guide})` : 'Crédito'
  const localPaid =
    localLoad !== null
      ? creditPaidTextOf(localLoad)
      : payload.paid === true
        ? 'Pagado'
        : payload.paid === false
          ? 'Pendiente'
          : 'Sin datos'
  pushDifference(
    differences,
    label,
    localPaid,
    serverLoad !== null ? creditPaidTextOf(serverLoad) : 'Sin datos',
  )
}

const appendExpenseDifferences = (
  localState: unknown,
  serverState: unknown,
  differences: ConflictFieldDifference[],
): void => {
  const localExpenses = asExpenseArray(localState)
  const serverExpenses = asExpenseArray(serverState)
  if (localExpenses === null && serverExpenses === null) return
  const localList = (localExpenses ?? []).filter(hasExpenseContent)
  const serverList = (serverExpenses ?? []).filter(hasExpenseContent)

  pushDifference(
    differences,
    'Cantidad de gastos',
    String(localList.length),
    String(serverList.length),
  )
  pushDifference(
    differences,
    'Total de gastos',
    formatMoney(totalAmountOf(localList)),
    formatMoney(totalAmountOf(serverList)),
  )

  const localById = new Map(localList.map((expense) => [textOf(expense.id), expense]))
  const serverById = new Map(
    serverList.map((expense) => [textOf(expense.id), expense]),
  )
  const ids = [...new Set([...localById.keys(), ...serverById.keys()])]
  for (const id of ids) {
    const localExpense = localById.get(id)
    const serverExpense = serverById.get(id)
    const localText =
      localExpense === undefined ? 'No existe' : formatExpenseItem(localExpense)
    const serverText =
      serverExpense === undefined ? 'No existe' : formatExpenseItem(serverExpense)
    if (localText === serverText) continue
    const concept =
      textOf(localExpense?.concept) ||
      textOf(serverExpense?.concept) ||
      expenseCategoryTextOf(localExpense?.category ?? serverExpense?.category)
    differences.push({
      label: `Gasto «${concept}»`,
      local: localText,
      server: serverText,
    })
  }
}

const buildDifferencesOf = (
  conflict: OfflineConflict,
  localState: unknown,
  serverState: unknown,
): ConflictFieldDifference[] => {
  const differences: ConflictFieldDifference[] = []
  const localTrip = isTripLike(localState) ? localState : null
  const serverTrip = isTripLike(serverState) ? serverState : null

  if (localTrip !== null && serverTrip !== null) {
    appendTripDifferences(differences, localTrip, serverTrip)
  }
  appendCreditDifference(conflict, localTrip, serverTrip, differences)
  appendExpenseDifferences(localState, serverState, differences)
  return differences
}

/**
 * Todo lo que el diálogo de conflicto muestra para una operación: nombre legible, resumen de
 * ambos estados y diferencias campo a campo, sin exponer detalles técnicos del transporte.
 */
export function conflictPresentationOf(
  conflict: OfflineConflict,
  index: number,
  total: number,
): OfflineConflictPresentation {
  const safeTotal = Math.max(1, Math.trunc(Number.isFinite(total) ? total : 1))
  const safeIndex = Math.min(
    Math.max(0, Math.trunc(Number.isFinite(index) ? index : 0)),
    safeTotal - 1,
  )
  const localState = localStateOf(conflict.operation)
  const serverState = conflict.serverState
  const trip = entityTripOf(conflict, localState, serverState)
  const detail = conflict.message === null ? '' : conflict.message.trim()

  return {
    counterText: `Conflicto ${safeIndex + 1} de ${safeTotal}`,
    operationLabel: operationLabels[conflict.operation.kind],
    entityName: entityNameOf(conflict, trip),
    reasonText: reasonTexts[conflict.reason],
    localHeading: 'Tu cambio local',
    serverHeading: 'Estado en el servidor',
    localSummary: localSummaryOf(conflict, localState),
    serverSummary: serverSummaryOf(conflict, serverState),
    differences: buildDifferencesOf(conflict, localState, serverState),
    detail: detail === '' ? null : detail,
  }
}
