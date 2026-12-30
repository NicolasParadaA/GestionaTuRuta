import { useRef, useState, type FormEvent } from 'react'
import { InputText } from 'primereact/inputtext'
import { Link, useSearchParams } from 'react-router'
import { Spinner } from '../../../shared/ui/LoadingSpinner'
import { OfflineStatusBanner } from '../../fletes'
import { resetPasswordErrorMessageOf } from '../data/authApi'
import { useResetPasswordMutation } from '../data/authQueries'

const passwordMinLength = 8
const passwordMaxLength = 128

/**
 * Pantalla pública `/restablecer?token=...`: pide la nueva contraseña y su confirmación, con
 * mínimo 8 caracteres, y llama a la API solo después de validar en pantalla. Si falta el token
 * muestra un aviso claro sin formulario; si el token es inválido o expiró, el error de la API
 * queda en un `role="alert"` y el formulario sigue disponible para reintentar o pedir otro enlace.
 */
export function ResetPasswordScreen() {
  const [searchParams] = useSearchParams()
  const token = (searchParams.get('token') ?? '').trim()
  const reset = useResetPasswordMutation()
  const submittingRef = useRef(false)
  const [submitting, setSubmitting] = useState(false)
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  const pending = submitting || reset.isPending

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (submittingRef.current || token === '') return

    if (password.length < passwordMinLength || password.length > passwordMaxLength) {
      setError('La contraseña debe tener entre 8 y 128 caracteres.')
      return
    }
    if (password !== confirmation) {
      setError('Las contraseñas no coinciden. Inténtalo de nuevo.')
      return
    }

    submittingRef.current = true
    setSubmitting(true)
    setError(null)
    try {
      await reset.mutateAsync({ token, password })
      setDone(true)
    } catch (resetError) {
      setError(resetPasswordErrorMessageOf(resetError))
    } finally {
      submittingRef.current = false
      setSubmitting(false)
    }
  }

  return (
    <main className="flex min-h-dvh flex-col bg-gray-50 text-gray-900">
      <OfflineStatusBanner />
      <div className="flex flex-1 items-center justify-center px-4 py-8">
        <section
          aria-labelledby="reset-password-title"
          className="w-full max-w-sm rounded-xl border border-gray-200 bg-white p-4 lg:p-6"
        >
        <span className="text-xs font-medium text-gray-500">GestionaTuRuta</span>
        <h1 id="reset-password-title" className="mt-1 text-2xl font-semibold text-gray-900">
          Restablecer contraseña
        </h1>

        {token === '' ? (
          <>
            <p
              role="alert"
              className="mt-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800"
            >
              El enlace para restablecer tu contraseña está incompleto. Solicita uno nuevo.
            </p>
            <Link
              to="/recuperar"
              className="mt-6 inline-flex min-h-12 w-full items-center justify-center rounded-md border border-gray-300 bg-white px-4 text-sm font-medium text-blue-700 transition-colors hover:bg-gray-50"
            >
              Solicitar un nuevo enlace
            </Link>
            <Link
              to="/login"
              className="inline-flex min-h-12 w-full items-center justify-center text-sm font-medium text-blue-700 hover:underline"
            >
              Volver a iniciar sesión
            </Link>
          </>
        ) : done ? (
          <>
            <p
              role="status"
              className="mt-4 rounded-md border border-green-200 bg-green-50 p-3 text-sm text-green-800"
            >
              Tu contraseña se restableció correctamente. Ya puedes iniciar sesión con tu nueva
              contraseña.
            </p>
            <Link
              to="/login"
              className="mt-6 inline-flex min-h-12 w-full items-center justify-center rounded-md border border-gray-300 bg-white px-4 text-sm font-medium text-blue-700 transition-colors hover:bg-gray-50"
            >
              Ir a iniciar sesión
            </Link>
          </>
        ) : (
          <>
            <p className="mt-2 text-sm text-gray-600">
              Ingresa y confirma tu nueva contraseña (mínimo 8 caracteres).
            </p>

            <form
              className="mt-6 grid gap-4"
              onSubmit={handleSubmit}
              noValidate
              aria-busy={pending || undefined}
            >
              <div className="grid gap-2">
                <label
                  htmlFor="reset-password"
                  className="text-sm leading-none font-medium text-gray-900"
                >
                  Nueva contraseña
                </label>
                <InputText
                  id="reset-password"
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
              </div>

              <div className="grid gap-2">
                <label
                  htmlFor="reset-confirmation"
                  className="text-sm leading-none font-medium text-gray-900"
                >
                  Confirmar contraseña
                </label>
                <InputText
                  id="reset-confirmation"
                  className="h-12 w-full min-w-0"
                  type="password"
                  name="confirm-password"
                  autoComplete="new-password"
                  maxLength={passwordMaxLength}
                  value={confirmation}
                  disabled={pending}
                  onChange={(event) => setConfirmation(event.currentTarget.value)}
                />
              </div>

              {error !== null && (
                <p
                  role="alert"
                  className="m-0 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800"
                >
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={pending}
                aria-busy={pending || undefined}
                className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-md bg-blue-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {pending && <Spinner className="text-base" />}
                <span>Guardar contraseña</span>
              </button>

              <Link
                to="/recuperar"
                className="inline-flex min-h-12 items-center justify-center text-sm font-medium text-blue-700 hover:underline"
              >
                Solicitar un nuevo enlace
              </Link>
              <Link
                to="/login"
                className="inline-flex min-h-12 items-center justify-center text-sm font-medium text-blue-700 hover:underline"
              >
                Volver a iniciar sesión
              </Link>
            </form>
          </>
        )}
        </section>
      </div>
    </main>
  )
}
