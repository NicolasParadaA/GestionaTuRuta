import { useRef, useState, type FormEvent } from 'react'
import { Button } from 'primereact/button'
import { Dialog } from 'primereact/dialog'
import { InputText } from 'primereact/inputtext'
import { Spinner } from '../../../components/ui/LoadingSpinner'
import { adminUsersErrorMessageOf } from '../data/adminUsersErrors'
import { useResetAdminUserPasswordMutation } from '../data/adminUsersQueries'
import {
  passwordHintMessage,
  passwordMaxLength,
  passwordMinLength,
  validatePassword,
  type AdminUser,
} from '../domain/adminUsers'

type Props = {
  user: AdminUser
  onCancel: () => void
  onReset: () => void
}

/** Resets another user's password; the API revokes that user's sessions. */
export function ResetPasswordDialog({ user, onCancel, onReset }: Props) {
  const reset = useResetAdminUserPasswordMutation()
  const submittingRef = useRef(false)
  const [submitting, setSubmitting] = useState(false)
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const pending = submitting || reset.isPending

  const handleCancel = () => {
    if (submittingRef.current || reset.isPending) return
    onCancel()
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (submittingRef.current) return

    const validation = validatePassword(password)
    if (!validation.ok) {
      setError(validation.message)
      return
    }

    submittingRef.current = true
    setSubmitting(true)
    setError(null)
    try {
      await reset.mutateAsync({ id: user.id, password: validation.value })
      onReset()
    } catch (resetError) {
      setError(adminUsersErrorMessageOf(resetError, 'resetPassword'))
    } finally {
      submittingRef.current = false
      setSubmitting(false)
    }
  }

  return (
    <Dialog
      visible
      onHide={handleCancel}
      modal
      dismissableMask
      closeOnEscape
      closable
      showCloseIcon={false}
      draggable={false}
      resizable={false}
      header="Restablecer contraseña"
      className="w-11/12 max-w-md"
    >
      <form
        className="grid gap-4"
        onSubmit={handleSubmit}
        noValidate
        aria-busy={pending || undefined}
      >
        {error !== null && (
          <p
            role="alert"
            className="m-0 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800"
          >
            {error}
          </p>
        )}

        <p className="m-0 text-sm text-gray-700">
          Define una nueva contraseña para {user.name}. Se cerrarán sus sesiones activas.
        </p>

        <div className="grid gap-2">
          <label
            htmlFor="reset-user-password"
            className="text-sm leading-none font-medium text-gray-900"
          >
            Nueva contraseña
          </label>
          <InputText
            id="reset-user-password"
            className="h-12 w-full min-w-0"
            type="password"
            name="new-password"
            autoComplete="new-password"
            minLength={passwordMinLength}
            maxLength={passwordMaxLength}
            value={password}
            disabled={pending}
            onChange={(event) => setPassword(event.currentTarget.value)}
          />
          <p className="m-0 text-xs text-gray-600">{passwordHintMessage}</p>
        </div>

        <div className="flex flex-col-reverse gap-2 border-t border-gray-200 pt-3 sm:flex-row sm:justify-end">
          <Button
            type="button"
            label="Cancelar"
            severity="secondary"
            outlined
            disabled={pending}
            className="min-h-12"
            onClick={handleCancel}
          />
          <Button
            type="submit"
            disabled={pending}
            aria-busy={pending || undefined}
            className="inline-flex min-h-12 items-center justify-center gap-2"
          >
            {pending && <Spinner className="text-base" />}
            <span>Guardar nueva contraseña</span>
          </Button>
        </div>
      </form>
    </Dialog>
  )
}
