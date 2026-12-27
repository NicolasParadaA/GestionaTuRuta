import { parseDecimal } from '../../../shared/lib/number'

/**
 * Una carga de combustible anotada dentro de un flete: odómetro, litros y monto.
 *
 * Los tres datos toleran vacío (`null`): una carga incompleta se guarda igual, y el cálculo de
 * km/L la excluye hasta que se complete. El odómetro de la carga se guarda tal como se anota; la
 * fórmula de km/L usa los odómetros inicial y final del flete, no el de cada carga.
 */
export type FuelLoad = {
  /** Identidad estable generada una sola vez al crear la fila. */
  id: string
  /** Kilómetros que marcaba el odómetro al cargar, o `null` mientras falte. */
  odometer: number | null
  /** Litros cargados, o `null` mientras falte. */
  liters: number | null
  /** Monto pagado en CLP, o `null` mientras falte. */
  amount: number | null
}

/**
 * Si la carga tiene algo anotado, aunque sea un solo dato.
 *
 * La fila vacía que abre el editor no cuenta como carga: no hay registro de cargas mientras
 * odómetro, litros y monto sigan en `null`. Basta uno escrito para que la carga exista.
 */
export const isContentfulFuelLoad = (load: FuelLoad): boolean =>
  load.odometer !== null || load.liters !== null || load.amount !== null

/**
 * Si la carga tiene sus tres datos completos.
 *
 * Una carga incompleta se guarda igual, pero el rendimiento del viaje la excluye hasta que tenga
 * odómetro, litros y monto: los tres son parte de una carga completa.
 */
export const isCompleteFuelLoad = (load: FuelLoad): boolean =>
  load.odometer !== null && load.liters !== null && load.amount !== null

/**
 * Lo que el chofer escribió en el campo «Litros» del editor, ya clasificado.
 *
 * Vacío es válido y significa «todavía no lo anoto»; un número finito no negativo es válido y
 * conserva todos sus decimales; el texto que no se entiende y los negativos se rechazan en vez
 * de convertirse en `null` o en un número negativo.
 */
export type FuelLitersReading =
  | { status: 'empty' }
  | { status: 'valid'; liters: number }
  | { status: 'invalid' }
  | { status: 'negative' }

/** Lee los litros del editor con la regla es-CL de `parseDecimal`, exigiendo no negativos. */
export function readLitersInput(value: string): FuelLitersReading {
  const typed = value.trim()
  if (typed === '') return { status: 'empty' }

  const liters = parseDecimal(typed)
  if (liters === null || !Number.isFinite(liters)) return { status: 'invalid' }
  if (liters < 0 || Object.is(liters, -0)) return { status: 'negative' }

  return { status: 'valid', liters }
}
