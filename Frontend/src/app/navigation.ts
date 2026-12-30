/**
 * Destinos de la navegación principal de la aplicación.
 *
 * S1 quita «Nuevo flete» de la navegación (se abre desde la tarjeta de acción de Inicio);
 * «Ver mis fletes» se conserva en la barra superior de escritorio. Quedan «Menú inicio»,
 * «Ver mis fletes», «Ver mis gastos», «Créditos» y «Utilidad» (más «Usuarios» solo para
 * administradores).
 *
 * La barra superior de escritorio (`TopBar`) consume esta lista.
 */

import { isAdminRole } from '../shared/lib/roles'

/** Un destino de la navegación: ruta, rótulo e icono PrimeIcons de su tarjeta en Inicio. */
export type Destination = {
  to: string
  label: string
  icon: string
}

export const destinations: readonly Destination[] = [
  { to: '/', label: 'Menú inicio', icon: 'pi-home' },
  { to: '/fletes', label: 'Ver mis fletes', icon: 'pi-truck' },
  { to: '/gastos', label: 'Ver mis gastos', icon: 'pi-receipt' },
  { to: '/creditos', label: 'Créditos', icon: 'pi-credit-card' },
  { to: '/utilidad', label: 'Utilidad', icon: 'pi-chart-line' },
]

/** Admin-only destination appended to the desktop navigation for administrator sessions. */
export const adminDestination: Destination = {
  to: '/usuarios',
  label: 'Usuarios',
  icon: 'pi-users',
}

/**
 * Destinations visible for the current session. «Usuarios» is only offered to the admin role;
 * every other session sees the same destinations as before.
 */
export function destinationsForUser(
  user: { role: string } | null | undefined,
): readonly Destination[] {
  return isAdminRole(user?.role) ? [...destinations, adminDestination] : destinations
}
