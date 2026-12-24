import { useRef, useState, type FormEvent } from 'react'
import { Button } from 'primereact/button'
import { Dialog } from 'primereact/dialog'
import { InputText } from 'primereact/inputtext'
import { Spinner } from '../../../components/ui/LoadingSpinner'
import {
  useCreateAdminUserMutation,
  useReconcileAdminUsersList,
} from '../data/adminUsersQueries'
import {
  adminUsersErrorMessageOf,
  createUserFailureKindOf,
  createUserUncertainMessage,
} from '../data/adminUsersErrors'
import {
  findCreatedUserByEmail,
  passwordMaxLength,
  passwordMinLength,
  userNameMaxLength,
  validateNewUserInput,
} from '../domain/adminUsers'

type Props = {
  onCancel: () => void
  onCreated: () => void
}

/** «Nuevo usuario» dialog: name, email and initial password with client validation and API errors. */
export function CreateUserDialog({ onCancel, onCreated }: Props) {
  const create = useCreateAdminUserMutation()
  const reconcileUsers = useReconcileAdminUsersList()
  const submittingRef = useRef(false)
  const [submitting, setSubmitting] = useState(false)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const pending = submitting || create.isPending

  const handleCancel = () => {
    if (submittingRef.current || create.isPending) return
    onCancel()
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (submittingRef.current) return

    const validation = validateNewUserInput({ name, email, password })
    if (!validation.ok) {
      setError(validation.message)
      return
    }

    submittingRef.current = true
    setSubmitting(true)
    setError(null)
    try {
      await create.mutateAsync(validation.value)
      onCreated()
    } catch (createError) {
      if (createUserFailureKindOf(createError) === 'ambiguous') {
        let reconciledUsers: Awaited<ReturnType<typeof reconcileUsers>> | null = null
        try {
          reconciledUsers = await reconcileUsers()
        } catch {
          reconciledUsers = null
        }
        if (
          reconciledUsers !== null &&
          findCreatedUserByEmail(reconciledUsers, validation.value.email) !== null
        ) {
          onCreated()
        } else {
          setError(createUserUncertainMessage)
        }
      } else {
        setError(adminUsersErrorMessageOf(createError, 'create'))
      }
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
      header="Nuevo usuario"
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

        <div className="grid gap-2">
          <label
            htmlFor="new-user-name"
            className="text-sm leading-none font-medium text-gray-900"
          >
            Nombre
          </label>
          <InputText
            id="new-user-name"
            className="h-12 w-full min-w-0"
            type="text"
            name="name"
            autoComplete="off"
            maxLength={userNameMaxLength}
            value={name}
            disabled={pending}
            onChange={(event) => setName(event.currentTarget.value)}
          />
        </div>

        <div className="grid gap-2">
          <label
            htmlFor="new-user-email"
            className="text-sm leading-none font-medium text-gray-900"
          >
            Correo
          </label>
          <InputText
            id="new-user-email"
            className="h-12 w-full min-w-0"
            type="email"
            name="email"
            autoComplete="email"
            inputMode="email"
            spellCheck={false}
            value={email}
            disabled={pending}
            onChange={(event) => setEmail(event.currentTarget.value)}
          />
        </div>

        <div className="grid gap-2">
          <label
            htmlFor="new-user-password"
            className="text-sm leading-none font-medium text-gray-900"
          >
            Contraseña inicial
          </label>
          <InputText
            id="new-user-password"
            className="h-12 w-full min-w-0"
            type="password"
            name="password"
            autoComplete="new-password"
            minLength={passwordMinLength}
            maxLength={passwordMaxLength}
            value={password}
            disabled={pending}
            onChange={(event) => setPassword(event.currentTarget.value)}
          />
          <p className="m-0 text-xs text-gray-600">Mínimo 8 caracteres.</p>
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
            <span>Crear usuario</span>
          </Button>
        </div>
      </form>
    </Dialog>
  )
}
