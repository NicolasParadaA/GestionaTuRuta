import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { LoadErrorState } from '../../../shared/ui/LoadErrorState'
import { LoadingState } from '../../../shared/ui/LoadingSpinner'
import { OfflineStatusBanner } from '../../fletes'
import { verifyEmailErrorMessageOf } from '../data/authApi'
import { useVerifyEmailMutation } from '../data/authQueries'

type VerifyStatus = 'idle' | 'success' | 'error'

/**
 * Pantalla pública `/verificar-correo?token=...`: al montar llama una sola vez a la API para
 * activar la cuenta y muestra carga, éxito o un error con «Reintentar». Si falta el token no
 * llama a la API y muestra un aviso claro; en todos los estados queda el enlace a `/login`.
 */
export function VerifyEmailScreen() {
  const [searchParams] = useSearchParams()
  const token = (searchParams.get('token') ?? '').trim()
  const verify = useVerifyEmailMutation()
  const { mutateAsync } = verify
  const requestRef = useRef(false)
  const attemptedTokenRef = useRef('')
  const [submitting, setSubmitting] = useState(false)
  const [status, setStatus] = useState<VerifyStatus>('idle')
  const [error, setError] = useState<string | null>(null)
  const pending = submitting || verify.isPending

  const runVerification = useCallback(async () => {
    if (requestRef.current || token === '') return
    requestRef.current = true
    setSubmitting(true)
    setStatus('idle')
    setError(null)
    try {
      await mutateAsync({ token })
      setStatus('success')
    } catch (verifyError) {
      setStatus('error')
      setError(verifyEmailErrorMessageOf(verifyError))
    } finally {
      requestRef.current = false
      setSubmitting(false)
    }
  }, [mutateAsync, token])

  useEffect(() => {
    if (token === '' || attemptedTokenRef.current === token) return
    attemptedTokenRef.current = token
    void runVerification()
  }, [runVerification, token])

  return (
    <main className="flex min-h-dvh flex-col bg-gray-50 text-gray-900">
      <OfflineStatusBanner />
      <div className="flex flex-1 items-center justify-center px-4 py-8">
        <section
          aria-labelledby="verify-email-title"
          className="w-full max-w-sm rounded-xl border border-gray-200 bg-white p-4 lg:p-6"
        >
        <span className="text-xs font-medium text-gray-500">GestionaTuRuta</span>
        <h1 id="verify-email-title" className="mt-1 text-2xl font-semibold text-gray-900">
          Verificar correo
        </h1>

        {token === '' ? (
          <>
            <p
              role="alert"
              className="mt-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800"
            >
              El enlace de verificación está incompleto. Revisa el correo que recibiste o pide uno
              nuevo.
            </p>
            <Link
              to="/login"
              className="mt-6 inline-flex min-h-12 w-full items-center justify-center rounded-md border border-gray-300 bg-white px-4 text-sm font-medium text-blue-700 transition-colors hover:bg-gray-50"
            >
              Ir a iniciar sesión
            </Link>
          </>
        ) : status === 'success' ? (
          <>
            <p
              role="status"
              className="mt-4 rounded-md border border-green-200 bg-green-50 p-3 text-sm text-green-800"
            >
              Tu correo se verificó correctamente. Ya puedes iniciar sesión.
            </p>
            <Link
              to="/login"
              className="mt-6 inline-flex min-h-12 w-full items-center justify-center rounded-md border border-gray-300 bg-white px-4 text-sm font-medium text-blue-700 transition-colors hover:bg-gray-50"
            >
              Ir a iniciar sesión
            </Link>
          </>
        ) : status === 'error' ? (
          <>
            <LoadErrorState
              className="mt-4"
              title="No pudimos verificar tu correo"
              message={error ?? 'No pudimos verificar tu correo. Inténtalo de nuevo.'}
              retrying={pending}
              onRetry={() => void runVerification()}
            />
            <Link
              to="/login"
              className="mt-4 inline-flex min-h-12 w-full items-center justify-center text-sm font-medium text-blue-700 hover:underline"
            >
              Ir a iniciar sesión
            </Link>
          </>
        ) : (
          <>
            <p className="mt-2 text-sm text-gray-600">
              Estamos verificando tu correo. Espera un momento.
            </p>
            <LoadingState className="mt-4" label="Verificando correo" />
            <Link
              to="/login"
              className="mt-4 inline-flex min-h-12 w-full items-center justify-center text-sm font-medium text-blue-700 hover:underline"
            >
              Ir a iniciar sesión
            </Link>
          </>
        )}
        </section>
      </div>
    </main>
  )
}
