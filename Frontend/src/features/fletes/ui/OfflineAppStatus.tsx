import { useState } from 'react'
import { useOfflineConflicts } from '../data/offlinePending'
import { getDefaultOfflineFletesService } from '../data/offlineService'
import { OfflineConflictDialog } from './OfflineConflictDialog'
import { OfflineStatusBanner } from './OfflineStatusBanner'

/**
 * Experiencia offline global del armazón protegido: barra superior de estado y diálogo de
 * conflictos caso a caso. Si el usuario cierra el conflicto para decidir después, la barra
 * mantiene el aviso y permite reabrirlo mientras la cola sigue en pausa.
 */
export function OfflineAppStatus() {
  const service = getDefaultOfflineFletesService()
  const conflicts = useOfflineConflicts(service)
  const [dismissedConflictId, setDismissedConflictId] = useState<string | null>(null)

  const activeConflict = conflicts[0] ?? null
  const dialogOpen =
    activeConflict !== null &&
    dismissedConflictId !== activeConflict.conflictId

  return (
    <>
      <OfflineStatusBanner onOpenConflict={() => setDismissedConflictId(null)} />
      <OfflineConflictDialog
        conflict={activeConflict}
        index={0}
        total={conflicts.length}
        open={dialogOpen}
        onClose={() => {
          if (activeConflict !== null) {
            setDismissedConflictId(activeConflict.conflictId)
          }
        }}
        onResolved={() => {
          if (activeConflict !== null) {
            setDismissedConflictId(activeConflict.conflictId)
          }
        }}
      />
    </>
  )
}
