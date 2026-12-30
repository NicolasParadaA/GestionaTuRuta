import { useRef, useState, type FormEvent } from 'react'
import { InputText } from 'primereact/inputtext'
import { Link } from 'react-router'
import { Spinner } from '../../../shared/ui/LoadingSpinner'
import { OfflineStatusBanner } from '../../fletes'
import { forgotPasswordErrorMessageOf } from '../data/authApi'
import { useForgotPasswordMutation } from '../data/authQueries'

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u

/**
 * Pantalla pública `/recuperar`: pide el correo y solicita el enlace de recuperación. Si la API
 * acepta la solicitud muestra siempre el mismo mensaje genérico para no revelar qué correos
 * existen; los fallos de red, servidor o correo no configurado quedan en un `role="alert"` con
 * el formulario intacto para reintentar.
 */
export function ForgotPasswordScreen() {
  const forgot = useForgotPasswordMutation()
  const submittingRef = useRef(false)
  const [submitting, setSubmitting] = useState(false)
  const [email, setEmail] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState(false)
  const pending = submitting || forgot.isPending

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (submittingRef.current) return

    const trimmedEmail = email.trim()
    if (!emailPattern.test(trimmedEmail)) {
      setError('Ingresa un correo válido.')
      return
    }

    submittingRef.current = true
    setSubmitting(true)
    setError(null)
    try {
      await forgot.mutateAsync({ email: trimmedEmail })
      setSent(true)
    } catch (forgotError) {
      setError(forgotPasswordErrorMessageOf(forgotError))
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
          aria-labelledby="forgot-password-title"
          className="w-full max-w-sm rounded-xl border border-gray-200 bg-white p-4 lg:p-6"
        >
        <span className="text-xs font-medium text-gray-500">GestionaTuRuta</span>
        <h1 id="forgot-password-title" className="mt-1 text-2xl font-semibold text-gray-900">
          Recuperar contraseña
        </h1>

        {sent ? (
          <>
            <p
              role="status"
              className="mt-4 rounded-md border border-green-200 bg-green-50 p-3 text-sm text-green-800"
            >
              Si el correo está registrado, te enviamos un enlace para restablecer tu contraseña.
              Revisa tu bandeja de entrada y el correo no deseado.
            </p>
            <Link
              to="/login"
              className="mt-6 inline-flex min-h-12 w-full items-center justify-center rounded-md border border-gray-300 bg-white px-4 text-sm font-medium text-blue-700 transition-colors hover:bg-gray-50"
            >
              Volver a iniciar sesión
            </Link>
          </>
        ) : (
          <>
            <p className="mt-2 text-sm text-gray-600">
              Ingresa tu correo y te enviaremos un enlace para restablecer tu contraseña.
            </p>

            <form
              className="mt-6 grid gap-4"
              onSubmit={handleSubmit}
              noValidate
              aria-busy={pending || undefined}
            >
              <div className="grid gap-2">
                <label
                  htmlFor="forgot-email"
                  className="text-sm leading-none font-medium text-gray-900"
                >
                  Correo
                </label>
                <InputText
                  id="forgot-email"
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
                <span>Enviar enlace</span>
              </button>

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
