import { z } from 'zod'
import { EXPENSE_CATEGORIES, LEGACY_EXPENSE_CATEGORY } from './expenseCategories.js'

/** Tope compartido de textos largos, alineado con `Frontend/src/features/fletes/ui/fieldLimits.ts`. */
export const TEXT_LIMIT = 120
/** Tope de notas del flete, alineado con `Frontend/src/features/fletes/ui/fieldLimits.ts`. */
export const NOTES_LIMIT = 500
/** Tope de identificadores de cliente aceptados en la API. */
export const ID_LIMIT = 200
/** Tope del timestamp de actualización aceptado en la API. */
export const UPDATED_AT_LIMIT = 64
export const FUEL_LOADS_MAX = 500
export const ADVANCES_MAX = 500
export const EXPENSES_MAX = 5000
export const REMOVED_EXPENSES_MAX = 5000
/** Tope de la guía de una carga de combustible. */
export const FUEL_GUIDE_LIMIT = 40

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/
const ISO_TIMESTAMP_PATTERN =
  /^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/

/** `''` o una fecha de calendario real en formato `YYYY-MM-DD`. */
export function isDateOrEmpty(value: string): boolean {
  if (value === '') return true
  if (!DATE_PATTERN.test(value)) return false

  const parsed = new Date(`${value}T00:00:00.000Z`)

  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
}

/** Fecha de calendario real en formato `YYYY-MM-DD`, sin admitir vacío. */
export function isRealDate(value: string): boolean {
  return value !== '' && isDateOrEmpty(value)
}

/** Fecha real que no es posterior al día actual (UTC). */
export function isNotFutureDate(value: string): boolean {
  return isRealDate(value) && value <= new Date().toISOString().slice(0, 10)
}

/** Timestamp ISO 8601 con fecha y hora reales. */
export function isIsoTimestamp(value: string): boolean {
  if (!ISO_TIMESTAMP_PATTERN.test(value)) return false
  if (!isRealDate(value.slice(0, 10))) return false
  return !Number.isNaN(Date.parse(value))
}

/** `''` o una hora en formato `HH:MM`. */
export function isTimeOrEmpty(value: string): boolean {
  return value === '' || TIME_PATTERN.test(value)
}

export const idInputSchema = z.string().min(1).max(ID_LIMIT)
export const nullableAmountSchema = z.number().finite().nonnegative().nullable()
export const dateInputSchema = z.string().refine(isDateOrEmpty, { message: 'Invalid date' })
export const nullableDateInputSchema = dateInputSchema.nullable()
export const timeInputSchema = z.string().refine(isTimeOrEmpty, { message: 'Invalid time' })

/** Canonical ids for fuel payment methods; UI labels live on the frontend. */
export const fuelPaymentMethodSchema = z.enum(['cash', 'shell', 'copec'])
export type FuelPaymentMethod = z.infer<typeof fuelPaymentMethodSchema>

/** Categorías de abono: catálogo de gastos más `fuel` («Combustible (efectivo)»). */
export const ADVANCE_CATEGORIES = [...EXPENSE_CATEGORIES, LEGACY_EXPENSE_CATEGORY] as const
export const advanceCategorySchema = z.enum(ADVANCE_CATEGORIES)
export type AdvanceCategory = z.infer<typeof advanceCategorySchema>

/** Recorta la guía y convierte vacío/ausente en `null` para conservar NULL histórico. */
export function normalizeFuelGuide(value: string | null | undefined): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed === '' ? null : trimmed
}

/** Clave de unicidad de la guía: recortada, sin distinguir mayúsculas. */
export function fuelGuideKey(value: string | null | undefined): string | null {
  const normalized = normalizeFuelGuide(value)
  return normalized === null ? null : normalized.toLowerCase()
}

export type AdvanceContentFields = {
  date: string
  concept: string
  amount: number | null
}

/** Un abono vacío (sin fecha, concepto ni monto) es solo un marcador del formulario. */
export function isContentfulAdvance(advance: AdvanceContentFields): boolean {
  return advance.date !== '' || advance.concept !== '' || advance.amount !== null
}

export type FuelLoadContentFields = {
  odometer: number | null
  liters: number | null
  amount: number | null
  paymentMethod: FuelPaymentMethod | null
  fuelDate?: string | null | undefined
  fuelGuide?: string | null | undefined
  creditPaid?: boolean | undefined
  creditPaidAt?: string | null | undefined
}

/** Una carga vacía (solo id y valores en null) no exige datos ni bloquea terminar. */
export function isContentfulFuelLoad(load: FuelLoadContentFields): boolean {
  return (
    load.odometer !== null ||
    load.liters !== null ||
    load.amount !== null ||
    load.paymentMethod !== null ||
    (load.fuelDate !== null && load.fuelDate !== undefined && load.fuelDate !== '') ||
    normalizeFuelGuide(load.fuelGuide) !== null ||
    load.creditPaid === true ||
    (load.creditPaidAt !== null && load.creditPaidAt !== undefined && load.creditPaidAt !== '')
  )
}

/** Rechaza ids repetidos dentro de una lista anidada (cargas o abonos). */
export function refineUniqueIds(
  items: readonly { id: string }[] | undefined,
  field: 'fuelLoads' | 'advances',
  ctx: z.RefinementCtx,
): void {
  if (items === undefined) return

  const seen = new Set<string>()
  for (const item of items) {
    if (seen.has(item.id)) {
      ctx.addIssue({
        code: 'custom',
        path: [field],
        message: `Duplicate ${field} id`,
      })
      return
    }
    seen.add(item.id)
  }
}
