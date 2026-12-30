import { useEffect } from 'react'
import { getDefaultOfflineFletesService } from '../features/fletes'
import { useActiveOfflineAccountId } from '../shared/offline'

/**
 * Arranca el monitor de conexión desde el inicio de la app —incluso en login, para mostrar el
 * estado real de red— y dispara la sincronización automática cuando hay una cuenta activa.
 */
export function OfflineRuntime() {
  const service = getDefaultOfflineFletesService()
  const accountId = useActiveOfflineAccountId(service.core)

  useEffect(() => {
    service.core.connection.start()
  }, [service])

  useEffect(() => {
    if (accountId === null) return
    void service.startSync().catch(() => undefined)
  }, [service, accountId])

  return null
}
