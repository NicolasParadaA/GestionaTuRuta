import { useSyncExternalStore } from 'react'
import type {
  ConnectionMonitor,
  OfflineConnectionSnapshot,
} from './connection'

export type OfflineStatusSource = Pick<
  ConnectionMonitor,
  'subscribe' | 'getSnapshot'
>

/** Hook listo para React 19: el snapshot es estable y solo cambia al variar el estado. */
export function useOfflineStatus(
  connection: OfflineStatusSource,
): OfflineConnectionSnapshot {
  return useSyncExternalStore(
    connection.subscribe,
    connection.getSnapshot,
    connection.getSnapshot,
  )
}
