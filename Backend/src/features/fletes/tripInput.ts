import { z } from 'zod'

/** Topes de largo alineados con `Frontend/src/features/fletes/ui/fieldLimits.ts`. */
const GUIDE_LIMIT = 40
const TEXT_LIMIT = 120
const NOTES_LIMIT = 500

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/

/** `''` o una fecha de calendario real en formato `YYYY-MM-DD`. */
function isDateOrEmpty(value: string): boolean {
  if (value === '') return true
  if (!DATE_PATTERN.test(value)) return false

  const parsed = new Date(`${value}T00:00:00.000Z`)

  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
}

/** `''` o una hora en formato `HH:MM`. */
function isTimeOrEmpty(value: string): boolean {
  return value === '' || TIME_PATTERN.test(value)
}

const nullableAmount = z.number().finite().nonnegative().nullable()

/**
 * Entrada del alta de fletes: solo los campos del núcleo de `TripRecord`.
 *
 * Un flete se puede guardar casi vacío: los textos admiten `''`, las fechas y horas
 * admiten `''` o su formato válido y los números admiten `null`. Las claves anidadas
 * que todavía no viven en la base (`fuelLoads`, `advances`, `expenses`) se descartan
 * sin rechazar el payload del frontend.
 */
export const tripInputSchema = z.object({
  id: z.string().min(1),
  updatedAt: z.string(),
  date: z.string().refine(isDateOrEmpty, { message: 'Invalid date' }),
  guide: z.string().max(GUIDE_LIMIT),
  origin: z.string().max(TEXT_LIMIT),
  destination: z.string().max(TEXT_LIMIT),
  product: z.string().max(TEXT_LIMIT),
  weight: nullableAmount,
  startOdometer: nullableAmount,
  endOdometer: nullableAmount,
  departure: z.string().refine(isTimeOrEmpty, { message: 'Invalid time' }),
  arrival: z.string().refine(isTimeOrEmpty, { message: 'Invalid time' }),
  notes: z.string().max(NOTES_LIMIT),
})
