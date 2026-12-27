import { z } from 'zod'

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

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/

/** `''` o una fecha de calendario real en formato `YYYY-MM-DD`. */
export function isDateOrEmpty(value: string): boolean {
  if (value === '') return true
  if (!DATE_PATTERN.test(value)) return false

  const parsed = new Date(`${value}T00:00:00.000Z`)

  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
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
