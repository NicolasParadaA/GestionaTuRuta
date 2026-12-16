/**
 * Destinos de la navegación principal de la aplicación.
 *
 * Desde la Historia 3b son cuatro: «Gastos» se suma como destino propio al lado de «Mis fletes»,
 * porque un gasto puede no ser de ningún viaje y necesita un lugar donde anotarse y mirarse.
 *
 * La barra superior de escritorio (`TopBar`) consume esta lista; las pantallas móviles enlazan
 * a los mismos destinos desde sus encabezados, pestañas y acciones locales.
 */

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
]
