import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  createAdminUser,
  deactivateAdminUser,
  listAdminUsersFromApi,
  reactivateAdminUser,
  resendAdminUserVerification,
  resetAdminUserPassword,
  type CreateAdminUserInput,
} from './adminUsersApi'

/** Shared query key for the admin user list (`GET /admin/users`). */
export const adminUsersQueryKey = ['admin', 'users'] as const

export function useAdminUsersQuery() {
  return useQuery({ queryKey: adminUsersQueryKey, queryFn: listAdminUsersFromApi })
}

function useInvalidateAdminUsers() {
  const queryClient = useQueryClient()
  return () => queryClient.invalidateQueries({ queryKey: adminUsersQueryKey })
}

export function useCreateAdminUserMutation() {
  const invalidate = useInvalidateAdminUsers()

  return useMutation({
    mutationFn: (input: CreateAdminUserInput) => createAdminUser(input),
    onSuccess: () => invalidate(),
  })
}

/** Refetches the list so an ambiguous create can be reconciled before retrying. */
export function useReconcileAdminUsersList() {
  const queryClient = useQueryClient()
  return () =>
    queryClient.fetchQuery({
      queryKey: adminUsersQueryKey,
      queryFn: listAdminUsersFromApi,
      staleTime: 0,
    })
}

export function useDeactivateAdminUserMutation() {
  const invalidate = useInvalidateAdminUsers()

  return useMutation({
    mutationFn: (id: string) => deactivateAdminUser(id),
    onSuccess: () => invalidate(),
  })
}

export function useReactivateAdminUserMutation() {
  const invalidate = useInvalidateAdminUsers()

  return useMutation({
    mutationFn: (id: string) => reactivateAdminUser(id),
    onSuccess: () => invalidate(),
  })
}

export function useResetAdminUserPasswordMutation() {
  const invalidate = useInvalidateAdminUsers()

  return useMutation({
    mutationFn: ({ id, password }: { id: string; password: string }) =>
      resetAdminUserPassword(id, password),
    onSuccess: () => invalidate(),
  })
}

export function useResendAdminUserVerificationMutation() {
  const invalidate = useInvalidateAdminUsers()

  return useMutation({
    mutationFn: (id: string) => resendAdminUserVerification(id),
    onSuccess: () => invalidate(),
  })
}
