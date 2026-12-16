/** Texto de un campo guardado: anything that is not a string is read as «no lo completé». */
export const readText = (record: Record<string, unknown>, field: string): string => {
  const value = record[field]
  return typeof value === 'string' ? value : ''
}

/** Un número finito guardado en `field`, o `null` si falta o no es un número válido. */
export const readFiniteNumber = (
  record: Record<string, unknown>,
  field: string,
): number | null => {
  const value = record[field]
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

/** Un booleano guardado: solo `true` de verdad cuenta; cualquier otra cosa se lee como `false`. */
export const readBoolean = (record: Record<string, unknown>, field: string): boolean =>
  record[field] === true

/**
 * Las entradas de una lista guardada que tienen forma de registro.
 *
 * Un registro guardado antes de una historia no trae la clave, y uno escrito a mano puede traer
 * cualquier cosa: los dos casos se leen como una lista vacía, en vez de romper el listado entero,
 * y los registros que no tienen forma de registro se descartan de a uno, igual que los fletes.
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

/**
 * Lee una lista guardada en `key`: ausente, con JSON inválido o con algo que no es una lista se
 * lee como una lista vacía; las entradas inválidas se descartan de a una.
 */
export const readStoredArray = <T>(
  key: string,
  asItem: (entry: unknown) => T | null,
): T[] => {
  const raw = window.localStorage.getItem(key)
  if (raw === null) return []

  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return []
  }
  return readList(parsed, asItem)
}

/** Escribe la lista completa en `key`; si el almacén falla, el error sube tal cual. */
export const writeStoredArray = <T>(key: string, items: readonly T[]): void => {
  window.localStorage.setItem(key, JSON.stringify(items))
}
