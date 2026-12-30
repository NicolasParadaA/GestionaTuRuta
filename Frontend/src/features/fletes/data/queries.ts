import { useQuery } from '@tanstack/react-query'
import { queryKeys } from './cache'
import { getDefaultOfflineFletesService } from './offlineService'

export {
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

/** Fletes activos: online persiste el snapshot y sin red devuelve el espejo local. */
export function useTripsQuery() {
  const service = getDefaultOfflineFletesService()
  return useQuery({ queryKey: queryKeys.trips, queryFn: () => service.loadTrips() })
}

/** Gastos de todos los fletes con la misma estrategia offline-first. */
export function useExpensesQuery() {
  const service = getDefaultOfflineFletesService()
  return useQuery({ queryKey: queryKeys.expenses, queryFn: () => service.loadExpenses() })
}

/** Detalle de un flete: 404 online guarda `null` y sin red devuelve el snapshot local. */
export function useTripQuery(tripId: string) {
  const service = getDefaultOfflineFletesService()
  return useQuery({
    queryKey: queryKeys.trip(tripId),
    queryFn: () => service.loadTrip(tripId),
    enabled: tripId !== '',
  })
}

/** Papelera offline-first con snapshot por cuenta. */
export function useTrashQuery() {
  const service = getDefaultOfflineFletesService()
  return useQuery({ queryKey: queryKeys.trash, queryFn: () => service.loadTrash() })
}
