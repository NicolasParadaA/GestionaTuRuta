/** La fecha guardada es `YYYY-MM-DD`; el sufijo `T00:00:00` la lee como hora local, sin correr el día. */
const dateFormat = new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'long', year: 'numeric' })

/** Una fecha como «14 de mayo de 2026», o `''` si el valor guardado no es una fecha legible. */
export function formatDate(date: string): string {
  const parsed = new Date(`${date}T00:00:00`)
  return Number.isNaN(parsed.getTime()) ? '' : dateFormat.format(parsed)
}

/** Nombres de los meses en es-CL, en minúsculas como se escriben en medio de una frase. */
const monthNames = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
] as const

const isoDatePattern = /^(\d{4})-(\d{2})-(\d{2})$/
const legacyDatePattern = /^(\d{2})-(\d{2})-(\d{4})$/

type DateParts = { year: number; month: number; day: number }

const pad2 = (value: number): string => String(value).padStart(2, '0')
const padYear = (value: number): string => String(value).padStart(4, '0')

/** Comprueba que el texto sea una fecha real `YYYY-MM-DD` usando componentes locales, sin UTC. */
export function isDateOnly(value: string): boolean {
  const match = isoDatePattern.exec(value)
  if (match === null) return false
  const [, year = '', month = '', day = ''] = match
  return isValidDateParts({ year: Number(year), month: Number(month), day: Number(day) })
}

/** Comprueba que el día exista en ese mes y año, sin confiar en la normalización de `Date`. */
const isValidDateParts = (parts: DateParts): boolean => {
  if (parts.month < 1 || parts.month > 12 || parts.day < 1 || parts.day > 31) return false
  const parsed = new Date(parts.year, parts.month - 1, parts.day)
  return (
    parsed.getFullYear() === parts.year &&
    parsed.getMonth() === parts.month - 1 &&
    parsed.getDate() === parts.day
  )
}

const toDateParts = (year: number, month: number, day: number): DateParts | null => {
  const parts = { year, month, day }
  return isValidDateParts(parts) ? parts : null
}

/**
 * Lee una fecha guardada en cualquiera de las dos formas del cuaderno: la actual `YYYY-MM-DD` o la
 * legada `DD-MM-YYYY`. Devuelve `null` si el texto no es una fecha real del calendario.
 */
const parseDateParts = (value: string): DateParts | null => {
  const text = value.trim()

  const iso = isoDatePattern.exec(text)
  if (iso !== null) {
    const [, year = '', month = '', day = ''] = iso
    return toDateParts(Number(year), Number(month), Number(day))
  }

  const legacy = legacyDatePattern.exec(text)
  if (legacy !== null) {
    const [, day = '', month = '', year = ''] = legacy
    return toDateParts(Number(year), Number(month), Number(day))
  }

  return null
}

/**
 * Normaliza una fecha guardada a `YYYY-MM-DD`: acepta la forma actual y la legada `DD-MM-YYYY`.
 * Devuelve `''` cuando el texto está vacío o no es una fecha real, para que la UI no invente un día.
 */
export function normalizeDate(value: string): string {
  const parts = parseDateParts(value)
  if (parts === null) return ''
  return `${padYear(parts.year)}-${pad2(parts.month)}-${pad2(parts.day)}`
}

/** Fecha corta visible `DD-MM-YYYY`, o `''` si el valor no es una fecha legible. */
export function formatShortDate(value: string): string {
  const parts = parseDateParts(value)
  if (parts === null) return ''
  return `${pad2(parts.day)}-${pad2(parts.month)}-${padYear(parts.year)}`
}

/** Día y mes `DD-MM` para las listas móviles, o `''` si el valor no es una fecha legible. */
export function formatDayMonth(value: string): string {
  const parts = parseDateParts(value)
  if (parts === null) return ''
  return `${pad2(parts.day)}-${pad2(parts.month)}`
}

const monthNameOf = (date: Date): string => {
  if (Number.isNaN(date.getTime())) return ''
  return monthNames[date.getMonth()] ?? ''
}

const capitalize = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1)

/** «Diciembre 2026» para la fecha local recibida (hoy por defecto), o `''` si la fecha no es válida. */
export function formatMonthYear(date: Date = new Date()): string {
  const month = monthNameOf(date)
  return month === '' ? '' : `${capitalize(month)} ${date.getFullYear()}`
}

/** «diciembre de 2026» para la fecha local recibida (hoy por defecto), o `''` si no es válida. */
export function formatMonthYearLower(date: Date = new Date()): string {
  const month = monthNameOf(date)
  return month === '' ? '' : `${month} de ${date.getFullYear()}`
}

/** «Diciembre» para la fecha local recibida (hoy por defecto), o `''` si la fecha no es válida. */
export function formatMonthName(date: Date = new Date()): string {
  const month = monthNameOf(date)
  return month === '' ? '' : capitalize(month)
}

const isSameLocalDay = (left: Date, right: Date): boolean =>
  left.getFullYear() === right.getFullYear() &&
  left.getMonth() === right.getMonth() &&
  left.getDate() === right.getDate()

/**
 * Marca de guardado relativa a la fecha local: «Hoy HH:mm», «Ayer HH:mm» o «DD-MM-YYYY HH:mm».
 *
 * El instante guardado es un ISO con zona; se muestra en la hora local del teléfono. Un valor
 * vacío o ilegible se lee como `''`, sin inventar una hora.
 */
export function formatSavedTime(timestamp: string, now: Date = new Date()): string {
  const text = timestamp.trim()
  if (text === '' || Number.isNaN(now.getTime())) return ''

  const saved = new Date(text)
  if (Number.isNaN(saved.getTime())) return ''

  const time = `${pad2(saved.getHours())}:${pad2(saved.getMinutes())}`
  if (isSameLocalDay(saved, now)) return `Hoy ${time}`

  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)
  if (isSameLocalDay(saved, yesterday)) return `Ayer ${time}`

  return `${pad2(saved.getDate())}-${pad2(saved.getMonth() + 1)}-${padYear(saved.getFullYear())} ${time}`
}

/** Clave `YYYY-MM` del mes calendario local de `date` (hoy por defecto), o `''` si no es válida. */
export function localMonthKeyOf(date: Date = new Date()): string {
  if (Number.isNaN(date.getTime())) return ''
  return `${padYear(date.getFullYear())}-${pad2(date.getMonth() + 1)}`
}

/** Clave `YYYY-MM-DD` de una fecha local, sin pasar por UTC. */
export function dateKeyOf(date: Date): string {
  if (Number.isNaN(date.getTime())) return ''
  return `${padYear(date.getFullYear())}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
}

/**
 * Primer y último día del mes calendario local de `referenceDate` (hoy por defecto), en
 * `YYYY-MM-DD`. El último día se calcula con el calendario local, así febrero bisiesto termina el
 * 29 y ningún huso horario corre el día.
 */
export function localMonthRangeOf(referenceDate: Date = new Date()): { from: string; to: string } {
  if (Number.isNaN(referenceDate.getTime())) return { from: '', to: '' }
  const monthKey = localMonthKeyOf(referenceDate)
  const lastDay = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth() + 1,
    0,
  ).getDate()
  return { from: `${monthKey}-01`, to: `${monthKey}-${pad2(lastDay)}` }
}

/** Clave `YYYY-MM` de una fecha guardada (`YYYY-MM-DD` o legada `DD-MM-YYYY`), o `''` si no es válida. */
export function monthKeyOf(value: string): string {
  const normalized = normalizeDate(value)
  return normalized === '' ? '' : normalized.slice(0, 7)
}

/** Si una fecha guardada cae en el mismo mes calendario local que `reference` (hoy por defecto). */
export function isInMonth(value: string, reference: Date = new Date()): boolean {
  const month = monthKeyOf(value)
  return month !== '' && month === localMonthKeyOf(reference)
}

/**
 * Fecha efectiva de un registro que puede no tener fecha propia: la primaria si existe, o la
 * heredada en su lugar. Ambas se aceptan en `YYYY-MM-DD` o legado `DD-MM-YYYY`; devuelve siempre
 * `YYYY-MM-DD` o `''`.
 */
export function effectiveDateOf(primary: string, fallback: string): string {
  const primaryDate = normalizeDate(primary)
  return primaryDate === '' ? normalizeDate(fallback) : primaryDate
}
