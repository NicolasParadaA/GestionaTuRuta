/** `true` only for the administrator role; the admin API checks the same value. */
export function isAdminRole(role: string | null | undefined): boolean {
  return role === 'admin'
}
