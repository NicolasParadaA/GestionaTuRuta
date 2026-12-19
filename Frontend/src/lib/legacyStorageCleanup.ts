/**
 * Claves viejas del almacén local del cuaderno de ruta que ya no tienen consumidores.
 *
 * Al iniciar la app se eliminan del navegador; no se migran ni se leen. El resto de las claves de
 * `localStorage` no se toca.
 */
export const legacyStorageKeys = [
  'mi-cuaderno-de-ruta.fletes.v1',
  'mi-cuaderno-de-ruta.gastos.v1',
  'mi-cuaderno-de-ruta.migracion.json',
  'mi-cuaderno-de-ruta.fletes-anidados.v1',
] as const

/**
 * Elimina las cuatro claves viejas de `localStorage` si el almacenamiento está disponible.
 *
 * Si el navegador bloquea o niega `localStorage`, se ignora el error para que la app pueda iniciar
 * igualmente.
 */
export function clearLegacyBrowserData(): void {
  try {
    const storage = window.localStorage
    for (const key of legacyStorageKeys) {
      storage.removeItem(key)
    }
  } catch {
    // Almacenamiento bloqueado o no disponible: la app debe iniciar igualmente.
  }
}
