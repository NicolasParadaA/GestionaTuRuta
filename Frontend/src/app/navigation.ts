/**
 * Destinos de la navegación principal de la aplicación.
 *
 * Desde la Historia 3b son cuatro: «Gastos» se suma como destino propio al lado de «Mis fletes»,
 * porque un gasto puede no ser de ningún viaje y necesita un lugar donde anotarse y mirarse.
 *
 * Se comparten entre la barra inferior de móvil (`BottomNav`) y el rail lateral de escritorio
 * (`NavRail`): mismas rutas, rótulos e iconos en los dos armazones, sin duplicar la lista.
 */

/** Un destino de la navegación: ruta, rótulo del artboard e icono PrimeIcons. */
export type Destination = {
  to: string
  label: string
  icon: string
}

export const destinations: readonly Destination[] = [
  { to: '/', label: 'Inicio', icon: 'pi-home' },
  { to: '/fletes/nuevo', label: 'Nuevo flete', icon: 'pi-plus-circle' },
  { to: '/fletes', label: 'Mis fletes', icon: 'pi-truck' },
  { to: '/gastos', label: 'Gastos', icon: 'pi-receipt' },
]
