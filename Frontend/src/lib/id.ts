/**
 * Identidad única de un registro nuevo: un flete o un abono.
 *
 * `crypto.randomUUID` solo existe en contextos seguros —https o localhost—. Abierta desde el
 * teléfono por `http://192.168…`, que es como se prueba una aplicación en la red de la casa, la
 * pantalla del flete nuevo se caía al abrir: el flete y la fila del abono piden su identidad antes
 * de que el chofer escriba nada.
 *
 * `crypto.getRandomValues` sí está disponible en cualquier contexto, así que sirve de respaldo. Con
 * 16 bytes aleatorios y los bits de versión y variante de un UUID v4, la identidad es igual de
 * irrepetible y tiene **la misma forma** que la de `randomUUID`: lo que ya está guardado no cambia
 * de aspecto y nada tiene que distinguir de dónde salió.
 */

/** Genera una identidad nueva, con `randomUUID` cuando el navegador lo permite. */
export function newId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }

  const bytes = crypto.getRandomValues(new Uint8Array(16))

  // Los dos nibbles que un UUID v4 lleva fijos: versión 4 y variante RFC 4122.
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80

  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')

  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join('-')
}
