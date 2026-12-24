import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router'
import {
  fetchCurrentUser,
  loginWithCredentials,
  logoutSession,
  requestPasswordReset,
  resetPassword,
  verifyEmail,
  type AuthUser,
} from './authApi'

/** Clave compartida de la sesión actual (`/auth/me`). */
export const sessionQueryKey = ['auth', 'me'] as const

/** Sesión actual: `null` significa sin sesión y un error se muestra aparte con reintento. */
export function useSessionQuery() {
  return useQuery({
    queryKey: sessionQueryKey,
    queryFn: fetchCurrentUser,
  })
}

/** Inicio de sesión: actualiza la sesión en caché sin recargar la página. */
export function useLoginMutation() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: ({ email, password }: { email: string; password: string }) =>
      loginWithCredentials(email, password),
    onSuccess: (user) => {
      queryClient.setQueryData<AuthUser | null>(sessionQueryKey, user)
    },
  })
}

/** Cierre de sesión: borra toda la caché de datos y vuelve a `/login`. */
export function useLogoutMutation() {
  const queryClient = useQueryClient()
  const navigate = useNavigate()

  return useMutation({
    mutationFn: logoutSession,
    onSuccess: () => {
      queryClient.clear()
      queryClient.setQueryData<AuthUser | null>(sessionQueryKey, null)
      void navigate('/login', { replace: true })
    },
  })
}

/** Solicitud de recuperación: no guarda datos y no enumera cuentas. */
export function useForgotPasswordMutation() {
  return useMutation({
    mutationFn: ({ email }: { email: string }) => requestPasswordReset(email),
  })
}

/**
 * Restablecimiento de contraseña: el backend revoca las sesiones existentes, así que la caché
 * local se limpia y la sesión queda sin usuario al volver al login.
 */
export function useResetPasswordMutation() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: ({ token, password }: { token: string; password: string }) =>
      resetPassword(token, password),
    onSuccess: () => {
      queryClient.clear()
      queryClient.setQueryData<AuthUser | null>(sessionQueryKey, null)
    },
  })
}

/** Verificación del correo con el token recibido por email. */
export function useVerifyEmailMutation() {
  return useMutation({
    mutationFn: ({ token }: { token: string }) => verifyEmail(token),
  })
}
