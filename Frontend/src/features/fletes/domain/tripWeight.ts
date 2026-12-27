import { parseDecimal } from '../../../shared/lib/number'

const KILOGRAMS_PER_TONNE = 1000

/**
 * Lo que el chofer escribió en el campo «Toneladas» del editor, ya clasificado.
 *
 * Vacío significa «todavía no lo anoto»; un número finito no negativo se guarda convertido a
 * kilos (`toneladas * 1000`), que es la unidad canónica del dominio y la API. El texto inválido y
 * los negativos se rechazan en vez de convertirse en `null` o en un peso negativo.
 */
export type WeightReading =
  | { status: 'empty' }
  | { status: 'valid'; kilograms: number }
  | { status: 'invalid' }
  | { status: 'negative' }

/** Contexto del peso guardado que el editor muestra en toneladas y conserva crudo en kilos. */
export type SavedWeight = {
  /** Texto en toneladas que el campo mostraba al abrir el flete. */
  text: string
  /** Kilos crudos guardados, o `null` cuando el flete no tiene peso. */
  kilograms: number | null
}

/** Lee las toneladas del editor con la regla es-CL de `parseDecimal` y las lleva a kilos. */
export function readWeightInput(value: string): WeightReading {
  const typed = value.trim()
  if (typed === '') return { status: 'empty' }

  const tonnes = parseDecimal(typed)
  if (tonnes === null || !Number.isFinite(tonnes)) return { status: 'invalid' }
  if (tonnes < 0 || Object.is(tonnes, -0)) return { status: 'negative' }

  const rawKilograms = tonnes * KILOGRAMS_PER_TONNE
  if (!Number.isFinite(rawKilograms)) return { status: 'invalid' }

  // Corrige el ruido binario de la multiplicación decimal (`1,005 * 1000`) sin redondear kilos.
  const kilograms = Number(rawKilograms.toPrecision(15))
  return { status: 'valid', kilograms }
}

/**
 * Peso en kilos que se guarda desde el editor del flete.
 *
 * Si el texto en toneladas no cambió, devuelve el valor crudo guardado aunque la pantalla lo
 * muestre con dos decimales; si cambió, lee las toneladas escritas y las convierte a kilos.
 */
export function savedWeightKilograms(typed: string, saved: SavedWeight): number | null {
  if (typed === saved.text) return saved.kilograms

  const reading = readWeightInput(typed)
  return reading.status === 'valid' ? reading.kilograms : null
}
