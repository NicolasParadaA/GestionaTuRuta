import { useEffect, useState } from 'react'
import { getDefaultOfflineFletesService } from '../../fletes'
import { useOfflineStatus } from '../../../shared/offline'
import { LoadErrorState } from '../../../shared/ui/LoadErrorState'
import { LoadingState, Spinner } from '../../../shared/ui/LoadingSpinner'
import { useSessionQuery } from '../../auth'
import { useLoadErrorState } from '../../../shared/lib/useLoadErrorState'
import { BackButton } from '../../../shared/ui/BackButton'
import { adminUsersErrorMessageOf, adminUsersSuccessMessages } from '../data/adminUsersErrors'
import {
  useAdminUsersQuery,
  useDeactivateAdminUserMutation,
  useReactivateAdminUserMutation,
  useResendAdminUserVerificationMutation,
} from '../data/adminUsersQueries'
import {
  actionsForUser,
  formatCreatedAt,
  resendVerificationStateOf,
  roleLabelOf,
  userStatusOf,
  type AdminUser,
} from '../domain/adminUsers'
import { ConfirmUserDialog } from './ConfirmUserDialog'
import { CreateUserDialog } from './CreateUserDialog'
import { ResetPasswordDialog } from './ResetPasswordDialog'

const noUsers: readonly AdminUser[] = []

const primaryActionClass =
  'inline-flex min-h-12 items-center justify-center gap-2 rounded-md bg-blue-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60'
const secondaryActionClass =
  'inline-flex min-h-12 items-center justify-center gap-2 rounded-md border border-gray-300 bg-white px-3 text-xs font-medium text-gray-900 transition-colors hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-60'
const deactivateActionClass =
  'inline-flex min-h-12 items-center justify-center rounded-md border border-red-200 bg-white px-3 text-xs font-medium text-red-700 transition-colors hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-60'
const reactivateActionClass =
  'inline-flex min-h-12 items-center justify-center rounded-md border border-blue-200 bg-white px-3 text-xs font-medium text-blue-700 transition-colors hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-60'

type ConfirmTarget = {
  action: 'deactivate' | 'reactivate'
  user: AdminUser
}

function AdminUserCard({
  user,
  currentUserId,
  resendingId,
  disabled,
  onDeactivate,
  onReactivate,
  onResetPassword,
  onResendVerification,
}: {
  user: AdminUser
  currentUserId: string
  resendingId: string | null
  disabled: boolean
  onDeactivate: () => void
  onReactivate: () => void
  onResetPassword: () => void
  onResendVerification: () => void
}) {
  const actions = actionsForUser(user, currentUserId)
  const resendState = resendVerificationStateOf(user.id, resendingId)
  const status = userStatusOf(user)
  const createdAtLabel = formatCreatedAt(user.createdAt)
  const nameId = `admin-user-name-${user.id}`
  const selfNoteId = `admin-user-self-note-${user.id}`

  return (
    <li>
      <article
        aria-labelledby={nameId}
        className="flex h-full flex-col gap-3 rounded-xl border border-gray-200 bg-white p-4"
      >
        <header className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-1">
            <h2 id={nameId} className="text-base leading-snug font-semibold text-gray-900 wrap-break-word">
              {user.name}
            </h2>
            <p className="text-sm text-gray-600 wrap-break-word">{user.email}</p>
          </div>
          {actions.isSelf && (
            <span className="shrink-0 rounded-full bg-blue-50 px-2 py-1 text-xs font-medium text-blue-700">
              Tu cuenta
            </span>
          )}
        </header>

        <dl className="grid gap-2 border-t border-gray-100 pt-3 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <dt className="text-xs font-medium text-gray-500">Rol</dt>
            <dd className="m-0 font-medium text-gray-900">{roleLabelOf(user.role)}</dd>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <dt className="text-xs font-medium text-gray-500">Estado</dt>
            <dd className="m-0 flex flex-wrap items-center gap-2">
              <span
                className={
                  user.disabled
                    ? 'rounded-full bg-gray-100 px-2 py-1 text-xs font-medium text-gray-700'
                    : 'rounded-full bg-green-50 px-2 py-1 text-xs font-medium text-green-700'
                }
              >
                {status.label}
              </span>
              {status.pendingVerification && (
                <span className="rounded-full bg-amber-50 px-2 py-1 text-xs font-medium text-amber-800">
                  Pendiente de verificación
                </span>
              )}
            </dd>
          </div>
          {createdAtLabel !== '' && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <dt className="text-xs font-medium text-gray-500">Creado</dt>
              <dd className="m-0 text-gray-900">{createdAtLabel}</dd>
            </div>
          )}
        </dl>

        <div className="flex flex-wrap items-center gap-2 border-t border-gray-100 pt-3">
          {actions.statusAction === 'deactivate' && (
            <button
              type="button"
              disabled={disabled}
              onClick={onDeactivate}
              className={deactivateActionClass}
            >
              Desactivar
            </button>
          )}
          {actions.statusAction === 'reactivate' && (
            <button
              type="button"
              disabled={disabled}
              onClick={onReactivate}
              className={reactivateActionClass}
            >
              Reactivar
            </button>
          )}
          {actions.isSelf && (
            <>
              {!user.disabled && (
                <button
                  type="button"
                  disabled
                  aria-describedby={selfNoteId}
                  className={deactivateActionClass}
                >
                  Desactivar
                </button>
              )}
              <p id={selfNoteId} className="m-0 w-full text-xs text-gray-600">
                No puedes desactivar tu propia cuenta ni restablecer su contraseña desde aquí.
              </p>
            </>
          )}
          {actions.canResetPassword && (
            <button
              type="button"
              disabled={disabled}
              onClick={onResetPassword}
              className={secondaryActionClass}
            >
              Restablecer contraseña
            </button>
          )}
          {actions.canResendVerification && (
            <button
              type="button"
              disabled={resendState.disabled || disabled}
              aria-busy={resendState.pending || undefined}
              onClick={onResendVerification}
              className={secondaryActionClass}
            >
              {resendState.pending && <Spinner className="text-base" />}
              <span>Reenviar verificación</span>
            </button>
          )}
        </div>
      </article>
    </li>
  )
}

/**
 * «Usuarios» admin screen: lists accounts from `/admin/users` and offers create, deactivate,
 * reactivate, reset password and resend verification. The route guard keeps non-admin sessions out.
 */
export function AdminUsersScreen() {
  const session = useSessionQuery()
  const currentUserId = session.data?.id ?? ''
  const usersQuery = useAdminUsersQuery()
  const loadError = useLoadErrorState([usersQuery])
  const users = usersQuery.data ?? noUsers
  const loading = !loadError.failed && usersQuery.isPending
  const connection = getDefaultOfflineFletesService().core.connection
  const connectionSnapshot = useOfflineStatus(connection)
  const networkUnavailable = connectionSnapshot.status !== 'online'

  const deactivate = useDeactivateAdminUserMutation()
  const reactivate = useReactivateAdminUserMutation()
  const resend = useResendAdminUserVerificationMutation()

  const [createOpen, setCreateOpen] = useState(false)
  const [resetTarget, setResetTarget] = useState<AdminUser | null>(null)
  const [confirmTarget, setConfirmTarget] = useState<ConfirmTarget | null>(null)
  const [confirmError, setConfirmError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)
  const [resendingId, setResendingId] = useState<string | null>(null)

  useEffect(() => {
    return connection.subscribe(() => {
      if (connection.getSnapshot().status === 'online') return
      setCreateOpen(false)
      setResetTarget(null)
      setConfirmTarget(null)
      setConfirmError(null)
      setActionError(null)
    })
  }, [connection])

  const openCreate = () => {
    if (networkUnavailable) return
    setActionError(null)
    setSuccessMessage(null)
    setCreateOpen(true)
  }

  const openReset = (user: AdminUser) => {
    if (networkUnavailable) return
    setActionError(null)
    setSuccessMessage(null)
    setResetTarget(user)
  }

  const openConfirm = (action: ConfirmTarget['action'], user: AdminUser) => {
    if (networkUnavailable) return
    setActionError(null)
    setSuccessMessage(null)
    setConfirmError(null)
    setConfirmTarget({ action, user })
  }

  const closeConfirm = () => {
    setConfirmError(null)
    setConfirmTarget(null)
  }

  const handleConfirm = async () => {
    if (networkUnavailable || confirmTarget === null) return
    const { action, user } = confirmTarget
    setConfirmError(null)
    try {
      if (action === 'deactivate') await deactivate.mutateAsync(user.id)
      else await reactivate.mutateAsync(user.id)
      setConfirmTarget(null)
      setSuccessMessage(
        action === 'deactivate'
          ? adminUsersSuccessMessages.deactivated
          : adminUsersSuccessMessages.reactivated,
      )
    } catch (confirmFailure) {
      setConfirmError(adminUsersErrorMessageOf(confirmFailure, action))
    }
  }

  const handleResend = async (user: AdminUser) => {
    if (networkUnavailable || resendingId !== null) return
    setActionError(null)
    setSuccessMessage(null)
    setResendingId(user.id)
    try {
      await resend.mutateAsync(user.id)
      setSuccessMessage(adminUsersSuccessMessages.verificationResent)
    } catch (resendError) {
      setActionError(adminUsersErrorMessageOf(resendError, 'resendVerification'))
    } finally {
      setResendingId(null)
    }
  }

  const confirmTitle =
    confirmTarget === null
      ? ''
      : confirmTarget.action === 'deactivate'
        ? `¿Desactivar a ${confirmTarget.user.name}?`
        : `¿Reactivar a ${confirmTarget.user.name}?`
  const confirmDescription =
    confirmTarget?.action === 'deactivate'
      ? 'El usuario no podrá iniciar sesión y se cerrarán sus sesiones activas. Podrás reactivarlo cuando quieras.'
      : 'El usuario podrá volver a iniciar sesión con su correo y contraseña.'
  const confirmLabel = confirmTarget?.action === 'reactivate' ? 'Sí, reactivar' : 'Sí, desactivar'

  return (
    <section aria-labelledby="admin-users-title">
      <header className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-gray-200 bg-white px-4 py-3 lg:static lg:border-0 lg:bg-transparent lg:px-0 lg:py-0">
        <div className="flex min-w-0 items-center gap-2 lg:hidden">
          <BackButton
            label="Volver atrás"
            fallback="/"
            className="min-h-12 min-w-12 shrink-0 border border-gray-200 bg-white text-gray-900 hover:bg-gray-50"
          />
          <h1 id="admin-users-title" className="truncate text-xl font-semibold text-gray-900">
            Usuarios
          </h1>
        </div>

        <div className="hidden items-end justify-between gap-4 lg:flex">
          <div className="flex flex-col gap-1">
            <h1 className="text-2xl font-semibold text-gray-900">Usuarios</h1>
            <p className="text-sm text-gray-600">
              Crea cuentas, desactiva accesos y restablece contraseñas.
            </p>
          </div>
          <button
            type="button"
            disabled={networkUnavailable}
            onClick={openCreate}
            className={primaryActionClass}
          >
            <i aria-hidden="true" className="pi pi-plus" />
            <span>Nuevo usuario</span>
          </button>
        </div>
      </header>

      <div className="px-4 pt-4 pb-24 lg:px-0 lg:pt-6 lg:pb-0">
        {networkUnavailable && (
          <div
            role="alert"
            className="mt-0 mb-3 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"
          >
            <p className="m-0 font-semibold">Usuarios no está disponible sin conexión</p>
            <p className="m-0 mt-1 text-xs leading-snug">
              Necesitas conexión a internet para listar y administrar usuarios. Revisa tu
              conexión e inténtalo de nuevo.
            </p>
          </div>
        )}

        {successMessage !== null && (
          <p
            role="status"
            className="mt-0 mb-3 rounded-md border border-green-200 bg-green-50 p-3 text-sm text-green-800"
          >
            {successMessage}
          </p>
        )}

        {actionError !== null && (
          <p
            role="alert"
            className="mt-0 mb-3 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800"
          >
            {actionError}
          </p>
        )}

        {networkUnavailable ? (
          users.length > 0 ? (
            <ul className="grid gap-3 lg:grid-cols-2 lg:gap-4">
              {users.map((user) => (
                <AdminUserCard
                  key={user.id}
                  user={user}
                  currentUserId={currentUserId}
                  resendingId={resendingId}
                  disabled
                  onDeactivate={() => openConfirm('deactivate', user)}
                  onReactivate={() => openConfirm('reactivate', user)}
                  onResetPassword={() => openReset(user)}
                  onResendVerification={() => {
                    void handleResend(user)
                  }}
                />
              ))}
            </ul>
          ) : null
        ) : loadError.failed ? (
          <LoadErrorState
            title="No pudimos cargar los usuarios"
            message={loadError.message}
            retrying={loadError.retrying}
            onRetry={loadError.retry}
          />
        ) : loading ? (
          <LoadingState label="Cargando usuarios" />
        ) : users.length === 0 ? (
          <p
            role="status"
            className="rounded-xl border border-dashed border-gray-300 bg-white p-6 text-center text-sm text-gray-600"
          >
            No hay usuarios registrados.
          </p>
        ) : (
          <ul className="grid gap-3 lg:grid-cols-2 lg:gap-4">
            {users.map((user) => (
              <AdminUserCard
                key={user.id}
                user={user}
                currentUserId={currentUserId}
                resendingId={resendingId}
                disabled={false}
                onDeactivate={() => openConfirm('deactivate', user)}
                onReactivate={() => openConfirm('reactivate', user)}
                onResetPassword={() => openReset(user)}
                onResendVerification={() => {
                  void handleResend(user)
                }}
              />
            ))}
          </ul>
        )}
      </div>

      <footer className="fixed inset-x-0 bottom-0 z-30 border-t border-gray-200 bg-white px-4 py-3 lg:hidden">
        <button
          type="button"
          disabled={networkUnavailable}
          onClick={openCreate}
          className={`${primaryActionClass} w-full`}
        >
          <i aria-hidden="true" className="pi pi-plus" />
          <span>Nuevo usuario</span>
        </button>
      </footer>

      {createOpen && !networkUnavailable && (
        <CreateUserDialog
          onCancel={() => {
            setCreateOpen(false)
          }}
          onCreated={() => {
            setCreateOpen(false)
            setActionError(null)
            setSuccessMessage(adminUsersSuccessMessages.created)
          }}
        />
      )}

      {resetTarget !== null && !networkUnavailable && (
        <ResetPasswordDialog
          key={resetTarget.id}
          user={resetTarget}
          onCancel={() => {
            setResetTarget(null)
          }}
          onReset={() => {
            setResetTarget(null)
            setActionError(null)
            setSuccessMessage(adminUsersSuccessMessages.passwordReset)
          }}
        />
      )}

      <ConfirmUserDialog
        open={confirmTarget !== null && !networkUnavailable}
        title={confirmTitle}
        description={confirmDescription}
        confirmLabel={confirmLabel}
        tone={confirmTarget?.action === 'deactivate' ? 'danger' : 'primary'}
        errorMessage={confirmError}
        onConfirm={handleConfirm}
        onCancel={closeConfirm}
      />
    </section>
  )
}
