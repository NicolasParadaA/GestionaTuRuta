import { useRef, useState, type FormEvent } from 'react'
import { InputText } from 'primereact/inputtext'
import { Link, useLocation } from 'react-router'
import { Spinner } from '../../../shared/ui/LoadingSpinner'
import { OfflineStatusBanner } from '../../fletes'
import { loginErrorMessageOf, sessionExpiredMessage } from '../data/authApi'
import { useLoginMutation } from '../data/authQueries'

type LoginLocationState = {
  reason?: unknown
} | null

/**
 * Pantalla pública `/login`: tarjeta blanca centrada sobre fondo gris con la paleta nativa de
 * Tailwind, campos de 48 px, etiquetas accesibles «Correo»/«Contraseña» y botón «Entrar» que se
 * deshabilita con spinner mientras la API responde. Un 401/400 muestra «Correo o contraseña
 * incorrectos»; un 403 distingue correo sin verificar de cuenta desactivada. Si se llegó desde
 * una API protegida con 401, se conserva el aviso de sesión vencida en un `role="status"`
 * separado del error del formulario (`role="alert"`).
 */
export function LoginScreen() {
  const location = useLocation()
  const state = location.state as LoginLocationState
  const sessionExpired = state?.reason === 'expired'

  const login = useLoginMutation()
  const submittingRef = useRef(false)
  const [submitting, setSubmitting] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const pending = submitting || login.isPending

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (submittingRef.current) return

    submittingRef.current = true
    setSubmitting(true)
    setError(null)
    try {
      await login.mutateAsync({ email, password })
    } catch (loginError) {
      setError(loginErrorMessageOf(loginError))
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
          aria-labelledby="login-title"
          className="w-full max-w-sm rounded-xl border border-gray-200 bg-white p-4 lg:p-6"
        >
        <span className="text-xs font-medium text-gray-500">GestionaTuRuta</span>
        <h1 id="login-title" className="mt-1 text-2xl font-semibold text-gray-900">
          Iniciar sesión
        </h1>
        <p className="mt-2 text-sm text-gray-600">
          Ingresa con tu correo y contraseña para continuar.
        </p>

        {sessionExpired && (
          <p
            role="status"
            className="mt-4 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800"
          >
            {sessionExpiredMessage}
          </p>
        )}

        <form
          className="mt-6 grid gap-4"
          onSubmit={handleSubmit}
          noValidate
          aria-busy={pending || undefined}
        >
          <div className="grid gap-2">
            <label
              htmlFor="login-email"
              className="text-sm leading-none font-medium text-gray-900"
            >
              Correo
            </label>
            <InputText
              id="login-email"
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
              htmlFor="login-password"
              className="text-sm leading-none font-medium text-gray-900"
            >
              Contraseña
            </label>
            <InputText
              id="login-password"
              className="h-12 w-full min-w-0"
              type="password"
              name="password"
              autoComplete="current-password"
              value={password}
              disabled={pending}
              onChange={(event) => setPassword(event.currentTarget.value)}
            />
          </div>

          <Link
            to="/recuperar"
            className="inline-flex min-h-12 items-center self-start text-sm font-medium text-blue-700 hover:underline"
          >
            ¿Olvidaste tu contraseña?
          </Link>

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
            <span>Entrar</span>
          </button>
        </form>
        </section>
      </div>
    </main>
  )
}
