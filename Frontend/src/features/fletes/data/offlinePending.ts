import { useEffect, useState } from 'react'
import type { OfflineConflict, OutboxOperation } from '../../../shared/offline/types'
import {
  creditPendingKey,
  expensePendingKey,
  getDefaultOfflineFletesService,
  pendingCountsByEntityOf,
  tripPendingKey,
  type OfflineFletesService,
  type PendingEntityCounts,
} from './offlineService'

/** Operaciones pendientes de la cuenta activa (para avisos y badges de T5B). */
export function usePendingOutbox(
  service: OfflineFletesService = getDefaultOfflineFletesService(),
): OutboxOperation[] {
  const [operations, setOperations] = useState<OutboxOperation[]>([])
  useEffect(() => {
    let cancelled = false
    const reload = (): void => {
      void service
        .listPendingOutbox()
        .then((list) => {
          if (!cancelled) setOperations(list)
        })
        .catch(() => {
          if (!cancelled) setOperations([])
        })
    }
    reload()
    const unsubscribeOutbox = service.subscribeOutbox(reload)
    const unsubscribeAccount = service.core.subscribeAccount(reload)
    return () => {
      cancelled = true
      unsubscribeOutbox()
      unsubscribeAccount()
    }
  }, [service])
  return operations
}

/** Cantidad total de cambios pendientes de sincronizar. */
export function usePendingOutboxCount(
  service: OfflineFletesService = getDefaultOfflineFletesService(),
): number {
  const [count, setCount] = useState(0)
  useEffect(() => {
    let cancelled = false
    const reload = (): void => {
      void service
        .pendingCountForActive()
        .then((value) => {
          if (!cancelled) setCount(value)
        })
        .catch(() => {
          if (!cancelled) setCount(0)
        })
    }
    reload()
    const unsubscribeOutbox = service.subscribeOutbox(reload)
    const unsubscribeAccount = service.core.subscribeAccount(reload)
    return () => {
      cancelled = true
      unsubscribeOutbox()
      unsubscribeAccount()
    }
  }, [service])
  return count
}

/** Conteo por entidad: claves `trip:<id>`, `expense:<id>` y `credit:<tripId>:<loadId>`. */
export function usePendingCountsByEntity(
  service: OfflineFletesService = getDefaultOfflineFletesService(),
): PendingEntityCounts {
  const operations = usePendingOutbox(service)
  return pendingCountsByEntityOf(operations)
}

export function usePendingTripCount(
  tripId: string,
  service: OfflineFletesService = getDefaultOfflineFletesService(),
): number {
  return usePendingCountsByEntity(service)[tripPendingKey(tripId)] ?? 0
}

export function usePendingExpenseCount(
  expenseId: string,
  service: OfflineFletesService = getDefaultOfflineFletesService(),
): number {
  return usePendingCountsByEntity(service)[expensePendingKey(expenseId)] ?? 0
}

export function usePendingCreditCount(
  tripId: string,
  loadId: string,
  service: OfflineFletesService = getDefaultOfflineFletesService(),
): number {
  return usePendingCountsByEntity(service)[creditPendingKey(tripId, loadId)] ?? 0
}

/** Conflictos pendientes de resolución (diálogo caso a caso de T5B). */
export function useOfflineConflicts(
  service: OfflineFletesService = getDefaultOfflineFletesService(),
): OfflineConflict[] {
  const [conflicts, setConflicts] = useState<OfflineConflict[]>([])
  useEffect(() => {
    let cancelled = false
    const reload = (): void => {
      void service
        .listConflicts()
        .then((list) => {
          if (!cancelled) setConflicts(list)
        })
        .catch(() => {
          if (!cancelled) setConflicts([])
        })
    }
    reload()
    const unsubscribeOutbox = service.subscribeOutbox(reload)
    const unsubscribeAccount = service.core.subscribeAccount(reload)
    return () => {
      cancelled = true
      unsubscribeOutbox()
      unsubscribeAccount()
    }
  }, [service])
  return conflicts
}
