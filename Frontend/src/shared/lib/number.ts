/**
 * Números tal como los escribe y los lee un chofer chileno: coma decimal y punto de miles.
 *
 * Vive aquí, junto a `cn`, porque no es una regla de los fletes sino del idioma: las pantallas
 * de dinero de las historias 2 a 4 van a necesitar exactamente el mismo par de funciones.
 */

/** Un tramo de dígitos sin separador: `28000`. */
const digitsPattern = /^\d+$/

/**
 * Miles ya agrupados: `28.000`, `1.234.567`.
 *
 * El primer grupo lleva de uno a tres dígitos y todos los demás van de exactamente tres, que es
 * justo lo que escribe el formato de salida y, por lo tanto, lo que el chofer vuelve a teclear.
 */
const groupedPattern = /^\d{1,3}(?:\.\d{3})+$/

/** Formato de lectura de es-CL: agrupa los miles con punto y escribe la coma decimal. */
const decimalFormat = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 20 })

/** Rendimiento y litros del editor: siempre dos decimales, con coma es-CL. */
const twoDecimalsFormat = new Intl.NumberFormat('es-CL', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

/**
 * Los dígitos de una parte entera, sin sus puntos de miles, o `null` si no es una parte entera.
 *
 * El vacío se acepta a propósito: en `,5` la parte entera ausente es cero, no un error.
 */
function digitsOfIntegerPart(part: string): string | null {
  if (part === '') return ''
  if (digitsPattern.test(part)) return part
  if (groupedPattern.test(part)) return part.replaceAll('.', '')
  return null
}

/** El número escrito sin su signo, ya convertido; `null` cuando no es un número bajo la regla. */
function readMagnitude(typed: string): number | null {
  const commaAt = typed.indexOf(',')

  // La coma manda: es el separador decimal, así que los puntos a su izquierda son de miles.
  if (commaAt >= 0) {
    const whole = digitsOfIntegerPart(typed.slice(0, commaAt))
    const fraction = typed.slice(commaAt + 1)
    if (whole === null || !digitsPattern.test(fraction)) return null
    return Number(`${whole}.${fraction}`)
  }

  // Sin coma, el punto sólo agrupa miles si toda la cifra encaja en grupos de tres.
  if (groupedPattern.test(typed)) return Number(typed.replaceAll('.', ''))

  // Cualquier otro punto es la coma decimal: `2.5` son dos kilos y medio y `.5` medio kilo.
  const parts = typed.split('.')
  if (parts.length === 2) {
    const [whole = '', fraction = ''] = parts
    if ((whole === '' || digitsPattern.test(whole)) && digitsPattern.test(fraction)) {
      return Number(`${whole}.${fraction}`)
    }
  }

  // Sin punto, queda el entero suelto: `28000` y también el cero de verdad.
  return digitsPattern.test(typed) ? Number(typed) : null
}

/**
 * Lee lo que el chofer tecleó en kilos, con la regla del idioma y no la del punto flotante.
 *
 * La coma siempre es el separador decimal. El punto separa miles sólo cuando le siguen
 * exactamente tres dígitos, que es el ancho de un grupo de miles; con cualquier otra cantidad
 * de dígitos detrás, el punto es la coma decimal. De ahí salen los dos casos que importan:
 *
 * - `2.5` son dos kilos y medio (un dígito detrás del punto), y `.5` es medio kilo;
 * - `2.500` son dos mil quinientos (tres dígitos detrás del punto), y `1.234.567` lleva dos
 *   grupos de tres, así que sus dos puntos son de miles.
 *
 * Con dos o más puntos todos tienen que ser de miles: `1.234.56` y `2.500.50` no son números,
 * porque un punto de miles con dos dígitos detrás no existe en es-CL. Cuando hay coma, la coma
 * decide: `2.500,5` son dos mil quinientos con medio, y los puntos de su izquierda son de miles.
 *
 * Devuelve `null` cuando no hay número que leer: el campo vacío (que sigue significando «no lo
 * sé todavía», no cero kilos) y cualquier texto que no encaje en la regla, como `abc` o `2,5,5`.
 * No se adivina: un valor que no se entiende no se guarda a medias.
 */
export function parseDecimal(value: string): number | null {
  const typed = value.trim()
  if (typed === '') return null

  const negative = typed.startsWith('-')
  const magnitude = readMagnitude(typed.replace(/^[+-]/, ''))
  if (magnitude === null) return null
  return negative ? -magnitude : magnitude
}

/**
 * Escribe un número en es-CL para mostrarlo: `2.5` como «2,5» y `28000` como «28.000».
 *
 * Los decimales se conservan tal como se guardaron, sin redondear ni rellenar: el número que se
 * muestra es el número que hay, porque un peso redondeado en pantalla es otro peso.
 */
export function formatDecimal(value: number): string {
  return decimalFormat.format(value)
}

/**
 * El rendimiento en km/L con exactamente dos decimales y coma es-CL: `2,41 km/L`.
 *
 * El redondeo a dos decimales ocurre sólo al mostrar: el km/L calculado por el dominio sigue sin
 * redondear y el formateador genérico `formatDecimal` no cambia.
 */
export function formatEfficiency(value: number): string {
  return `${twoDecimalsFormat.format(value)} km/L`
}

/**
 * Litros tal como se muestran en el campo del editor: dos decimales y coma es-CL, sin unidad.
 *
 * El redondeo a dos decimales es solo de lectura: el valor crudo guardado en el dominio no se
 * toca, y al guardar se persiste ese valor crudo sin redondearlo en silencio.
 */
export function formatLitersInput(value: number): string {
  return twoDecimalsFormat.format(value)
}

/** Total de litros del flete en el editor: dos decimales es-CL con la unidad: `325,25 L`. */
export function formatLiters(value: number): string {
  return `${formatLitersInput(value)} L`
}

/**
 * Peso en toneladas para el campo del editor: dos decimales es-CL, sin unidad.
 *
 * El dominio y la API conservan los kilos; la UI muestra y edita toneladas (`kg / 1000`).
 */
export function formatWeightInput(kilograms: number): string {
  return twoDecimalsFormat.format(kilograms / 1000)
}

/**
 * Peso como se muestra en toda la UI: dos decimales es-CL y la unidad `toneladas`.
 *
 * Ejemplo: `25250` kg se muestra como `25,25 toneladas`; los miles usan punto es-CL.
 */
export function formatWeight(kilograms: number): string {
  return `${formatWeightInput(kilograms)} toneladas`
}

/**
 * Litros agregados de todos los fletes en «Mis gastos»: entero es-CL con separador de miles y la
 * unidad: `325.250 L`.
 *
 * Recibe la suma cruda de las cargas y redondea una sola vez acá; nunca redondea carga por carga.
 */
export function formatAggregateLiters(value: number): string {
  const rounded = Math.round(value)
  const normalized = Object.is(rounded, -0) ? 0 : rounded
  return `${formatDecimal(normalized)} L`
}

/**
 * Un monto en pesos como lo lee el chofer: `$202.000`, y el signo **antes** del peso cuando es
 * negativo —`-$60.000`—, que es como se escribe el dinero en español. El cero no lleva signo.
 */
export const formatMoney = (amount: number): string =>
  `${amount < 0 ? '-' : ''}$${formatDecimal(Math.abs(amount))}`
