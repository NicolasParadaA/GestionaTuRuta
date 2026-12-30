import { deepStrictEqual, ok, strictEqual } from 'node:assert'
import { test } from 'node:test'
import type { OfflineConflict, OutboxOperation } from '../../src/shared/offline'
import {
  conflictActionDescriptions,
  conflictActionLabels,
  conflictPresentationOf,
  offlineBannerModelOf,
  pendingChangesTextOf,
  pendingSyncBadgeLabel,
} from '../../src/features/fletes/ui/offlinePresentation'
import {
  logoutPendingDescriptionOf,
  logoutSyncRemainingMessageOf,
  pendingLogoutChangesTextOf,
} from '../../src/features/auth/ui/logoutMessages'
import { sampleAdvance, sampleExpense, sampleFuelLoad, sampleTrip } from './fixtures'

const baseOperation = (patch: Partial<OutboxOperation> = {}): OutboxOperation => ({
  opId: 'op-1',
  accountId: 'user-a',
  kind: 'trip.update',
  entityId: 'trip-1',
  payload: {},
  baseVersion: null,
  baseSnapshotHash: null,
  baseState: null,
  expectedAfterHash: null,
  expectedAfterState: null,
  createdAt: '2026-12-10T12:00:00.000Z',
  retries: 0,
  status: 'pending',
  sequence: 1,
  lastAttemptAt: null,
  nextAttemptAt: null,
  lastError: null,
  ...patch,
})

test('pending y banner describen conteo, estados de conexión y conflictos en es-CL', () => {
  strictEqual(pendingChangesTextOf(0), '0 cambios pendientes de sincronizar')
  strictEqual(pendingChangesTextOf(1), '1 cambio pendiente de sincronizar')
  strictEqual(pendingChangesTextOf(3), '3 cambios pendientes de sincronizar')
  strictEqual(pendingSyncBadgeLabel, 'Pendiente de sincronizar')

  strictEqual(
    offlineBannerModelOf({
      connection: { status: 'online', syncing: false },
      pendingCount: 0,
      conflictCount: 0,
    }),
    null,
  )

  const offline = offlineBannerModelOf({
    connection: { status: 'offline', syncing: false },
    pendingCount: 2,
    conflictCount: 0,
  })
  ok(offline !== null)
  strictEqual(offline.kind, 'offline')
  strictEqual(offline.title, 'Sin conexión a internet')
  strictEqual(offline.pendingText, '2 cambios pendientes de sincronizar')
  strictEqual(offline.showRetry, true)
  strictEqual(offline.showSyncNow, false)

  const server = offlineBannerModelOf({
    connection: { status: 'server_unavailable', syncing: false },
    pendingCount: 0,
    conflictCount: 0,
  })
  ok(server !== null)
  strictEqual(server.kind, 'server')
  strictEqual(server.title, 'Problemas con el servidor de la app')
  strictEqual(server.showRetry, true)

  const pending = offlineBannerModelOf({
    connection: { status: 'online', syncing: false },
    pendingCount: 1,
    conflictCount: 0,
  })
  ok(pending !== null)
  strictEqual(pending.kind, 'pending')
  strictEqual(pending.title, '1 cambio pendiente de sincronizar')
  strictEqual(pending.showSyncNow, true)

  const syncing = offlineBannerModelOf({
    connection: { status: 'online', syncing: true },
    pendingCount: 2,
    conflictCount: 0,
  })
  ok(syncing !== null)
  strictEqual(syncing.kind, 'syncing')
  strictEqual(syncing.title, 'Sincronizando cambios')
  strictEqual(syncing.syncing, true)
  strictEqual(syncing.showSyncNow, false)
  strictEqual(syncing.showRetry, false)

  const conflict = offlineBannerModelOf({
    connection: { status: 'online', syncing: false },
    pendingCount: 0,
    conflictCount: 2,
  })
  ok(conflict !== null)
  strictEqual(conflict.kind, 'conflict')
  strictEqual(conflict.title, 'Sincronización en pausa')
  ok(conflict.conflictText?.includes('2 conflictos'))
  strictEqual(conflict.showConflictAction, true)
})

test('el conflicto de un flete resume operación, entidad y diferencias local vs servidor', () => {
  const local = sampleTrip({
    id: 'trip-1',
    origin: 'Maipú',
    destination: 'Rancagua',
    freightValue: 100000,
    notes: 'local',
    finished: false,
  })
  const server = sampleTrip({
    id: 'trip-1',
    origin: 'Maipú',
    destination: 'Santiago',
    freightValue: 120000,
    notes: 'servidor',
    finished: true,
  })
  const conflict: OfflineConflict = {
    conflictId: 'op-1',
    accountId: 'user-a',
    operation: baseOperation({
      kind: 'trip.update',
      entityId: 'trip-1',
      payload: { trip: local },
      expectedAfterState: local,
    }),
    reason: 'base-mismatch',
    serverState: server,
    serverVersion: 'v2',
    serverSnapshotHash: 'hash',
    detectedAt: '2026-12-10T12:00:00.000Z',
    message: null,
  }

  const presentation = conflictPresentationOf(conflict, 0, 2)
  strictEqual(presentation.counterText, 'Conflicto 1 de 2')
  strictEqual(presentation.operationLabel, 'Editar flete')
  ok(presentation.entityName.includes('Maipú'))
  ok(presentation.reasonText.includes('servidor'))
  ok(presentation.localSummary.includes('Rancagua'))
  ok(presentation.serverSummary.includes('Santiago'))

  const notesDiff = presentation.differences.find((diff) => diff.label === 'Notas')
  ok(notesDiff !== undefined)
  strictEqual(notesDiff.local, 'local')
  strictEqual(notesDiff.server, 'servidor')
  const destinationDiff = presentation.differences.find(
    (diff) => diff.label === 'Destino',
  )
  ok(destinationDiff !== undefined)
  strictEqual(destinationDiff.local, 'Rancagua')
  strictEqual(destinationDiff.server, 'Santiago')
  const valueDiff = presentation.differences.find(
    (diff) => diff.label === 'Valor del flete',
  )
  ok(valueDiff !== undefined)
  ok(valueDiff.local.includes('100.000'))
  ok(valueDiff.server.includes('120.000'))
  const stateDiff = presentation.differences.find((diff) => diff.label === 'Estado')
  ok(stateDiff !== undefined)
  strictEqual(stateDiff.local, 'Sin terminar')
  strictEqual(stateDiff.server, 'Terminado')

  strictEqual(conflictActionLabels.retry, 'Reintentar')
  strictEqual(conflictActionLabels['discard-local'], 'Descartar local')
  strictEqual(conflictActionLabels['reload-server'], 'Recargar servidor')
  deepStrictEqual(Object.keys(conflictActionDescriptions).sort(), [
    'discard-local',
    'reload-server',
    'retry',
  ])
  ok(conflictActionDescriptions.retry.length > 15)
})

test('el conflicto de crédito compara el estado local Pagado contra el servidor Pendiente', () => {
  const localTrip = sampleTrip({
    id: 'trip-1',
    origin: 'Maipú',
    destination: 'Rancagua',
    fuelLoads: [
      sampleFuelLoad({
        id: 'load-1',
        paymentMethod: 'shell',
        fuelGuide: 'G-1',
        creditPaid: true,
        creditPaidAt: '2026-12-10T12:00:00.000Z',
      }),
    ],
  })
  const serverTrip = sampleTrip({
    id: 'trip-1',
    origin: 'Maipú',
    destination: 'Rancagua',
    fuelLoads: [
      sampleFuelLoad({
        id: 'load-1',
        paymentMethod: 'shell',
        fuelGuide: 'G-1',
        creditPaid: false,
        creditPaidAt: null,
      }),
    ],
  })
  const conflict: OfflineConflict = {
    conflictId: 'op-credit',
    accountId: 'user-a',
    operation: baseOperation({
      opId: 'op-credit',
      kind: 'credit.paid',
      entityId: 'trip-1',
      payload: { tripId: 'trip-1', loadId: 'load-1', paid: true },
      expectedAfterState: localTrip,
    }),
    reason: 'http-409',
    serverState: serverTrip,
    serverVersion: null,
    serverSnapshotHash: null,
    detectedAt: '2026-12-10T12:00:00.000Z',
    message: 'Los datos cambiaron en el servidor.',
  }

  const presentation = conflictPresentationOf(conflict, 1, 3)
  strictEqual(presentation.counterText, 'Conflicto 2 de 3')
  strictEqual(presentation.operationLabel, 'Cambiar estado de pago del crédito')
  const creditDiff = presentation.differences.find((diff) =>
    diff.label.startsWith('Crédito'),
  )
  ok(creditDiff !== undefined)
  strictEqual(creditDiff.local, 'Pagado')
  strictEqual(creditDiff.server, 'Pendiente')
  ok(presentation.entityName.includes('G-1'))
  ok(presentation.reasonText.includes('servidor'))
})

test('el conflicto de flete ignora cargas y abonos placeholder vacíos y tolera categoría nula', () => {
  const local = sampleTrip({
    id: 'trip-1',
    origin: 'Maipú',
    destination: 'Rancagua',
    fuelLoads: [
      sampleFuelLoad(),
      sampleFuelLoad({ id: 'carga', amount: 1000, paymentMethod: 'cash', liters: 10 }),
    ],
    advances: [
      sampleAdvance({ category: null }),
      sampleAdvance({ id: 'abono', category: 'toll', concept: 'Peaje', amount: 5000 }),
    ],
  })
  const server = sampleTrip({
    id: 'trip-1',
    origin: 'Maipú',
    destination: 'Rancagua',
    fuelLoads: [
      sampleFuelLoad({ id: 'carga', amount: 1000, paymentMethod: 'cash', liters: 10 }),
    ],
    advances: [
      sampleAdvance({ id: 'abono', category: 'toll', concept: 'Peaje', amount: 5000 }),
    ],
  })
  const conflict: OfflineConflict = {
    conflictId: 'op-1',
    accountId: 'user-a',
    operation: baseOperation({
      kind: 'trip.update',
      entityId: 'trip-1',
      payload: { trip: local },
      expectedAfterState: local,
    }),
    reason: 'base-mismatch',
    serverState: server,
    serverVersion: 'v2',
    serverSnapshotHash: 'hash',
    detectedAt: '2026-12-10T12:00:00.000Z',
    message: null,
  }
  const presentation = conflictPresentationOf(conflict, 0, 1)
  strictEqual(
    presentation.differences.some(
      (diff) => diff.label === 'Cargas de combustible' || diff.label === 'Abonos',
    ),
    false,
  )

  const legacyLocal = sampleTrip({
    ...local,
    advances: [
      sampleAdvance({ id: 'legado', category: null, concept: 'Peaje', amount: 5000 }),
    ],
  })
  const legacyConflict: OfflineConflict = {
    ...conflict,
    operation: baseOperation({
      kind: 'trip.update',
      entityId: 'trip-1',
      payload: { trip: legacyLocal },
      expectedAfterState: legacyLocal,
    }),
    serverState: sampleTrip({ ...server, advances: [] }),
  }
  const legacyPresentation = conflictPresentationOf(legacyConflict, 0, 1)
  const advanceDiff = legacyPresentation.differences.find((diff) => diff.label === 'Abonos')
  ok(advanceDiff !== undefined)
  strictEqual(advanceDiff.local, '1 abono · $5.000')
  strictEqual(advanceDiff.server, '0 abonos · $0')
})

test('el conflicto de gastos ignora el placeholder vacío y tolera categoría nula', () => {
  const empty = sampleExpense({
    id: 'vacio',
    tripId: 'trip-1',
    date: '',
    concept: '',
    amount: null,
    category: null,
  })
  const valid = sampleExpense({
    id: 'g1',
    tripId: 'trip-1',
    date: '2026-12-10',
    concept: 'Peaje',
    amount: 1000,
    category: 'toll',
  })
  const local = [empty, valid]
  const conflict: OfflineConflict = {
    conflictId: 'op-expenses',
    accountId: 'user-a',
    operation: baseOperation({
      kind: 'trip-expenses.replace',
      entityId: 'trip-1',
      payload: { expenses: local },
      expectedAfterState: local,
    }),
    reason: 'base-mismatch',
    serverState: [valid],
    serverVersion: 'v2',
    serverSnapshotHash: 'hash',
    detectedAt: '2026-12-10T12:00:00.000Z',
    message: null,
  }
  const presentation = conflictPresentationOf(conflict, 0, 1)
  strictEqual(presentation.localSummary, '1 gasto · $1.000')
  strictEqual(presentation.serverSummary, '1 gasto · $1.000')
  deepStrictEqual(presentation.differences, [])

  const legacy = sampleExpense({
    id: 'g2',
    tripId: 'trip-1',
    date: '2026-12-10',
    concept: 'Peaje sin categoría',
    amount: 2000,
    category: null,
  })
  const legacyConflict: OfflineConflict = {
    ...conflict,
    operation: baseOperation({
      kind: 'trip-expenses.replace',
      entityId: 'trip-1',
      payload: { expenses: [legacy] },
      expectedAfterState: [legacy],
    }),
    serverState: [],
  }
  const legacyPresentation = conflictPresentationOf(legacyConflict, 0, 1)
  ok(legacyPresentation.localSummary.includes('1 gasto'))
  const legacyDiff = legacyPresentation.differences.find((diff) => diff.label === 'Cantidad de gastos')
  ok(legacyDiff !== undefined)
  strictEqual(legacyDiff.local, '1')
  strictEqual(legacyDiff.server, '0')
})

test('los textos de cierre bloqueado explican los cambios pendientes sin descartarlos', () => {
  strictEqual(pendingLogoutChangesTextOf(1), '1 cambio pendiente de sincronizar')
  strictEqual(pendingLogoutChangesTextOf(2), '2 cambios pendientes de sincronizar')
  const description = logoutPendingDescriptionOf(2)
  ok(description.includes('2 cambios pendientes de sincronizar'))
  ok(description.includes('No se descartará ningún cambio'))
  const remaining = logoutSyncRemainingMessageOf(1)
  ok(remaining.includes('1 cambio pendiente de sincronizar'))
})
