import type { Trip } from '../domain/trip'

/**
 * Port of the storage boundary: the only shape the UI is allowed to depend on.
 *
 * Today the adapter is `localStorageTripRepository`; a future Express backend replaces that
 * file without touching a single screen. The port therefore stays synchronous and free of
 * browser details, and it carries only the operations this story needs: the list, adding a
 * trip to it, and replacing one already saved (P6b).
 *
 * `save` y `update` son dos operaciones y no una sola que haga las dos cosas: `save` inserta y
 * solo la llama la pantalla de un flete nuevo, con una identidad recién creada; `update`
 * reemplaza y nunca inserta. Escrito así, la regla de CA3 —una corrección no puede crear un
 * flete— vive dentro del puerto y de su adaptador, y no en la disciplina de quien llama.
 */
export interface TripRepository {
  /** Every saved trip, oldest first. Never throws: absent or unreadable storage is an empty list. */
  list(): readonly Trip[]
  /** Appends one trip, keeping the ones already saved. */
  save(trip: Trip): void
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
