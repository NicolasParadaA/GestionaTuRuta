import { useSyncExternalStore } from 'react'
import {
  getDefaultOfflineCore,
  type OfflineCore,
  type OfflineSessionState,
} from './core'

/** Cuenta activa del espacio offline compartido ( React 19 ). */
export function useActiveOfflineAccountId(core: OfflineCore = getDefaultOfflineCore()): string | null {
  return useSyncExternalStore(core.subscribeAccount, core.activeAccountId, core.activeAccountId)
}

/** Estado observable de sesión vencida para la interfaz. */
export function useOfflineSessionState(
  core: OfflineCore = getDefaultOfflineCore(),
): OfflineSessionState {
  return useSyncExternalStore(
    core.subscribeSessionState,
    core.getSessionState,
    core.getSessionState,
  )
}
