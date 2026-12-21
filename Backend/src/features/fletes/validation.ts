import { z } from 'zod'

/** Tope compartido de textos largos, alineado con `Frontend/src/features/fletes/ui/fieldLimits.ts`. */
export const TEXT_LIMIT = 120
/** Tope de notas del flete, alineado con `Frontend/src/features/fletes/ui/fieldLimits.ts`. */
export const NOTES_LIMIT = 500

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

export const nullableAmountSchema = z.number().finite().nonnegative().nullable()
export const dateInputSchema = z.string().refine(isDateOrEmpty, { message: 'Invalid date' })
export const timeInputSchema = z.string().refine(isTimeOrEmpty, { message: 'Invalid time' })
