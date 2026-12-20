import { z } from 'zod'

/** Topes de largo alineados con `Frontend/src/features/fletes/ui/fieldLimits.ts`. */
const GUIDE_LIMIT = 40
const TEXT_LIMIT = 120
const NOTES_LIMIT = 500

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
function isTimeOrEmpty(value: string): boolean {
  return value === '' || TIME_PATTERN.test(value)
}

const nullableAmount = z.number().finite().nonnegative().nullable()

/** Una carga de combustible del flete; sus tres números admiten `null`. */
const fuelLoadInputSchema = z.object({
  id: z.string().min(1),
  odometer: nullableAmount,
  liters: nullableAmount,
  amount: nullableAmount,
})

/** Un abono del flete; fecha, concepto y monto toleran el vacío. */
const advanceInputSchema = z.object({
  id: z.string().min(1),
  date: z.string().refine(isDateOrEmpty, { message: 'Invalid date' }),
  concept: z.string().max(TEXT_LIMIT),
  amount: nullableAmount,
})

/**
 * Entrada del alta de fletes: los campos del núcleo de `TripRecord`, sus
 * cargas de combustible y sus abonos opcionales.
 *
 * Un flete se puede guardar casi vacío: los textos admiten `''`, las fechas y horas
 * admiten `''` o su formato válido y los números admiten `null`. La clave anidada
 * que todavía no vive en la base (`expenses`) se descarta sin rechazar el payload
 * del frontend.
 */
const tripCoreFields = {
  updatedAt: z.string(),
  date: z.string().refine(isDateOrEmpty, { message: 'Invalid date' }),
  guide: z.string().max(GUIDE_LIMIT),
  origin: z.string().max(TEXT_LIMIT),
  destination: z.string().max(TEXT_LIMIT),
  product: z.string().max(TEXT_LIMIT),
  weight: nullableAmount,
  startOdometer: nullableAmount,
  endOdometer: nullableAmount,
  fuelLoads: z.array(fuelLoadInputSchema).optional(),
  advances: z.array(advanceInputSchema).optional(),
  departure: z.string().refine(isTimeOrEmpty, { message: 'Invalid time' }),
  arrival: z.string().refine(isTimeOrEmpty, { message: 'Invalid time' }),
  notes: z.string().max(NOTES_LIMIT),
}

export const tripInputSchema = z.object({
  id: z.string().min(1),
  ...tripCoreFields,
})

/**
 * Entrada de la actualización de fletes: el núcleo tiene las mismas reglas que
 * el alta, pero el id llega por la ruta. Si el body trae un id, se descarta
 * para que nunca reemplace al de la URL.
 */
export const tripUpdateInputSchema = z.object(tripCoreFields)

/** Entrada de `PUT /trips/:id/finished`: el flag booleano de terminado. */
export const tripFinishedInputSchema = z.object({
  finished: z.boolean(),
})

export type TripUpdateInput = z.infer<typeof tripUpdateInputSchema>
export type TripFinishedInput = z.infer<typeof tripFinishedInputSchema>
