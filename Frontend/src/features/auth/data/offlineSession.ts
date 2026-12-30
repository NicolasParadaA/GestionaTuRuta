import { RequestError, classifyError } from '../../../shared/api/errors'
import {
  getDefaultOfflineCore,
  type OfflineCore,
  type OfflineSessionState,
} from '../../../shared/offline/core'
import type { OfflineSession, OfflineUser } from '../../../shared/offline/types'

/** Error tipado cuando el cierre de sesión tiene cambios locales pendientes. */
export class OfflineLogoutBlockedError extends Error {
  readonly accountId: string
  readonly pendingCount: number

  constructor(accountId: string, pendingCount: number) {
    const label =
      pendingCount === 1 ? '1 cambio pendiente' : `${pendingCount} cambios pendientes`
    super(
      `Tienes ${label} de sincronizar. Sincronízalos o descártalos antes de cerrar sesión.`,
    )
    this.name = 'OfflineLogoutBlockedError'
    this.accountId = accountId
    this.pendingCount = pendingCount
  }
}

export function isOfflineLogoutBlockedError(
  error: unknown,
): error is OfflineLogoutBlockedError {
  return error instanceof OfflineLogoutBlockedError
}

/** `true` cuando el fallo es de conectividad y permite usar la sesión local guardada. */
export function isOfflineConnectivityFailure(error: unknown): boolean {
  if (error instanceof RequestError) {
    if (
      error.kind === 'offline' ||
      error.kind === 'network' ||
      error.kind === 'timeout'
    ) {
      return true
    }
    if (
      error.kind === 'http' &&
      error.status !== undefined &&
      (error.status >= 500 || error.status === 408)
    ) {
      return true
    }
    return false
  }
  const kind = classifyError(error)
  return kind === 'offline' || kind === 'network' || kind === 'timeout'
}

/** Guarda la sesión mínima del usuario (sin cookies ni secretos) y la marca activa. */
export async function persistCachedSession(
  user: OfflineUser,
  core: OfflineCore = getDefaultOfflineCore(),
  savedAt?: string,
): Promise<OfflineSession> {
  const session = await core.saveSession(user, savedAt)
  core.clearSessionExpired()
  return session
}

/** Lee la sesión local activa (o la más reciente en un arranque en frío). */
export async function readCachedSession(
  core: OfflineCore = getDefaultOfflineCore(),
): Promise<OfflineSession | null> {
  const session = await core.readActiveOrLatestSession()
  if (session !== null) core.setActiveAccountId(session.accountId)
  return session
}

/**
 * Limpia solo la sesión guardada de la cuenta (por ejemplo ante un 401).
 * Conserva secciones (snapshots) y outbox/conflictos para no perder trabajo pendiente.
 */
export async function clearCachedSessionOnly(
  core: OfflineCore = getDefaultOfflineCore(),
  accountId?: string,
): Promise<string | null> {
  return core.deleteSessionOnly(accountId)
}

export async function offlineAccountForLogout(
  core: OfflineCore = getDefaultOfflineCore(),
): Promise<string | null> {
  const active = core.activeAccountId()
  if (active !== null) return active
  const latest = await core.readLatestSession()
  return latest?.accountId ?? null
}

/** Cuenta los cambios pendientes de la cuenta que intenta cerrar sesión. */
export async function pendingOutboxCountForLogout(
  core: OfflineCore = getDefaultOfflineCore(),
): Promise<number> {
  const accountId = await offlineAccountForLogout(core)
  if (accountId === null) return 0
  return core.outbox.countPending(accountId)
}

/** Verifica que no haya outbox pendiente antes de cerrar sesión; devuelve la cuenta. */
export async function assertLogoutAllowed(
  core: OfflineCore = getDefaultOfflineCore(),
): Promise<string | null> {
  const accountId = await offlineAccountForLogout(core)
  if (accountId === null) return null
  const pending = await core.outbox.countPending(accountId)
  if (pending > 0) throw new OfflineLogoutBlockedError(accountId, pending)
  return accountId
}

/**
 * Borra los datos locales de la cuenta tras cerrar sesión (snapshots, sesión y outbox).
 * Solo actúa si el outbox está vacío; nunca toca otras cuentas del dispositivo.
 */
export async function clearLocalAccountAfterLogout(
  accountId: string | null,
  core: OfflineCore = getDefaultOfflineCore(),
): Promise<void> {
  const target = accountId ?? core.activeAccountId()
  if (target !== null) {
    const pending = await core.outbox.countPending(target)
    if (pending > 0) throw new OfflineLogoutBlockedError(target, pending)
    await core.clearAccount(target)
  }
  core.setActiveAccountId(null)
  core.clearSessionExpired()
}

/** Estado observable de sesión vencida para la capa de UI. */
export function offlineSessionState(
  core: OfflineCore = getDefaultOfflineCore(),
): OfflineSessionState {
  return core.getSessionState()
}

export function markOfflineSessionExpired(
  accountId: string,
  core: OfflineCore = getDefaultOfflineCore(),
): void {
  core.markSessionExpired(accountId)
}

export function clearOfflineSessionExpired(
  core: OfflineCore = getDefaultOfflineCore(),
): void {
  core.clearSessionExpired()
}
