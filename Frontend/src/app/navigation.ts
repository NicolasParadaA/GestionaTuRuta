/**
 * Destinos de la navegación principal de la aplicación.
 *
 * Desde la Historia 3b «Gastos» se suma como destino propio al lado de «Mis fletes», porque un
 * gasto puede no ser de ningún viaje y necesita un lugar donde anotarse y mirarse. S13 agrega
 * «Utilidad» como destino mensual propio.
 *
 * La barra superior de escritorio (`TopBar`) consume esta lista; las pantallas móviles enlazan
 * a los mismos destinos desde sus encabezados, pestañas y acciones locales.
 */

import { isAdminRole } from '../shared/lib/roles'

/** Un destino de la navegación: ruta y rótulo. */
export type Destination = {
  to: string
  label: string
}

export const destinations: readonly Destination[] = [
  { to: '/', label: 'Menú inicio' },
  { to: '/fletes/nuevo', label: 'Nuevo flete' },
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
