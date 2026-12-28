/**
 * Destinos de la navegación principal de la aplicación.
 *
 * S1 quita «Nuevo flete» de la navegación (se abre desde la tarjeta de acción de Inicio);
 * «Ver mis fletes» se conserva en la barra superior de escritorio. Quedan «Menú inicio»,
 * «Ver mis fletes», «Ver mis gastos» y «Utilidad» (más «Usuarios» solo para administradores).
 *
 * La barra superior de escritorio (`TopBar`) consume esta lista.
 */

import { isAdminRole } from '../shared/lib/roles'

/** Un destino de la navegación: ruta y rótulo. */
export type Destination = {
  to: string
  label: string
}

export const destinations: readonly Destination[] = [
  { to: '/', label: 'Menú inicio' },
  { to: '/fletes', label: 'Ver mis fletes' },
  { to: '/gastos', label: 'Ver mis gastos' },
  { to: '/utilidad', label: 'Utilidad' },
]

/** Admin-only destination appended to the desktop navigation for administrator sessions. */
export const adminDestination: Destination = { to: '/usuarios', label: 'Usuarios' }

/**
 * Destinations visible for the current session. «Usuarios» is only offered to the admin role;
 * every other session sees the same destinations as before.
 */
export function destinationsForUser(
  user: { role: string } | null | undefined,
): readonly Destination[] {
  return isAdminRole(user?.role) ? [...destinations, adminDestination] : destinations
}
