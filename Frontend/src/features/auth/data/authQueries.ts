import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router'
import {
  fetchCurrentUser,
  loginWithCredentials,
  logoutSession,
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
    mutationFn: ({ username, password }: { username: string; password: string }) =>
      loginWithCredentials(username, password),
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
