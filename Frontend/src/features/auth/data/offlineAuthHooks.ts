import { useEffect, useState } from 'react'
import { getDefaultOfflineCore, type OfflineCore } from '../../../shared/offline/core'
import { pendingOutboxCountForLogout } from './offlineSession'

/** Cuenta los cambios pendientes para bloquear el cierre de sesión desde la UI de T5B. */
export function useLogoutPendingCount(
  core: OfflineCore = getDefaultOfflineCore(),
): number {
  const [count, setCount] = useState(0)
  useEffect(() => {
    let cancelled = false
    const reload = (): void => {
      void pendingOutboxCountForLogout(core)
        .then((value) => {
          if (!cancelled) setCount(value)
        })
        .catch(() => {
          if (!cancelled) setCount(0)
        })
    }
    reload()
    const unsubscribeOutbox = core.outbox.subscribe(() => reload())
    const unsubscribeAccount = core.subscribeAccount(() => reload())
    return () => {
      cancelled = true
      unsubscribeOutbox()
      unsubscribeAccount()
    }
  }, [core])
  return count
}
