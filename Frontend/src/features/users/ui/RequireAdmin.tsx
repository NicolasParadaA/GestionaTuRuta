import type { ReactNode } from 'react'
import { Navigate } from 'react-router'
import { SessionGate } from '../../auth/ui/SessionGate'
import { canAccessAdminUsers } from '../domain/adminUsers'

/**
 * Admin-only route guard: non-admin sessions are redirected to `/` without rendering the screen.
 */
export function RequireAdmin({ children }: { children: ReactNode }) {
  return (
    <SessionGate>
      {(user) => (canAccessAdminUsers(user) ? <>{children}</> : <Navigate to="/" replace />)}
    </SessionGate>
  )
}
