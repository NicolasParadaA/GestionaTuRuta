/** Texto de un campo de la API: anything that is not a string is read as «no lo completé». */
export const readText = (record: Record<string, unknown>, field: string): string => {
  const value = record[field]
  return typeof value === 'string' ? value : ''
}

/** Un número finito en `field`, o `null` si falta o no es un número válido. */
export const readFiniteNumber = (
  record: Record<string, unknown>,
  field: string,
): number | null => {
  const value = record[field]
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

/** Un booleano de la API: solo `true` de verdad cuenta; cualquier otra cosa se lee como `false`. */
export const readBoolean = (record: Record<string, unknown>, field: string): boolean =>
  record[field] === true

/**
 * Las entradas de una lista recibida de la API que tienen forma de registro.
 *
 * Un payload inesperado puede traer cualquier cosa: lo que no es una lista se lee como una lista
 * vacía, en vez de romper el listado entero, y los registros que no tienen forma de registro se
 * descartan de a uno, igual que los fletes.
 */
export const readList = <T>(value: unknown, asItem: (entry: unknown) => T | null): T[] => {
  if (!Array.isArray(value)) return []

  const items: T[] = []
  for (const entry of value) {
    const item = asItem(entry)
    if (item !== null) items.push(item)
  }
  return items
}
