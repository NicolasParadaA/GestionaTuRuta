import type { Trip } from '../domain/trip'

/**
 * Puerto del almacenamiento local de fletes que aún usan las pantallas no migradas (Inicio,
 * edición, gastos, migración de gastos y la rama de edición del formulario). El alta y el listado
 * de la Historia 1 viven en `apiTripRepository` y no pasan por este puerto.
 *
 * Se conserva sincrónico y libre de detalles del navegador mientras esas pantallas sigan leyendo
 * `localStorageTripRepository` hasta sus historias (3 y 5–9). `update` reemplaza un flete existente
 * y nunca inserta; el alta ya no se escribe en el navegador.
 */
export interface TripRepository {
  /** Every saved trip, oldest first. Never throws: absent or unreadable storage is an empty list. */
  list(): readonly Trip[]
  /**
   * Replaces the saved trip that has the same `id`, keeping the other trips as they are, and
   * reports whether it found it.
   *
   * **Nunca agrega un flete.** Si el `id` no está guardado no escribe nada y devuelve `false`,
   * porque agregar ahí sería justo el duplicado que CA3 prohíbe: el flete que se está mirando
   * seguiría existiendo y la corrección aparecería como uno más. La pantalla de edición solo se
   * abre con la identidad de un flete que acaba de leer del mismo puerto, así que en el flujo
   * que esta historia permite el `false` no ocurre; si ocurriera, no se guarda nada y la
   * pantalla se queda con los valores escritos a la vista en lugar de volver a la lista.
   */
  update(trip: Trip): boolean
}
