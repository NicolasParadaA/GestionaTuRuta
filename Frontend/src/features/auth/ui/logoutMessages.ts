/** Copia es-CL compartida del bloqueo de cierre de sesión por cambios pendientes. */

const normalizeCount = (value: number): number =>
  Number.isFinite(value) ? Math.max(0, Math.trunc(value)) : 0

export function pendingLogoutChangesTextOf(count: number): string {
  const normalized = normalizeCount(count)
  return `${normalized} ${
    normalized === 1 ? 'cambio pendiente' : 'cambios pendientes'
  } de sincronizar`
}

export function logoutPendingDescriptionOf(count: number): string {
  return `Tienes ${pendingLogoutChangesTextOf(
    count,
  )}. Para proteger tus datos, sincronízalos antes de cerrar sesión. No se descartará ningún cambio.`
}

export function logoutSyncRemainingMessageOf(count: number): string {
  return `Aún quedan ${pendingLogoutChangesTextOf(
    count,
  )}. Revisa la conexión e inténtalo de nuevo.`
}
