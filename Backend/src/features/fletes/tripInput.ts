import { z } from 'zod'
import {
  NOTES_LIMIT,
  TEXT_LIMIT,
  dateInputSchema,
  nullableAmountSchema,
  timeInputSchema,
} from './validation.js'

/** Tope de guía alineado con `Frontend/src/features/fletes/ui/fieldLimits.ts`. */
const GUIDE_LIMIT = 40

/** Una carga de combustible del flete; sus tres números admiten `null`. */
const fuelLoadInputSchema = z.object({
  id: z.string().min(1),
  odometer: nullableAmountSchema,
  liters: nullableAmountSchema,
  amount: nullableAmountSchema,
})

/** Un abono del flete; fecha, concepto y monto toleran el vacío. */
const advanceInputSchema = z.object({
  id: z.string().min(1),
  date: dateInputSchema,
  concept: z.string().max(TEXT_LIMIT),
  amount: nullableAmountSchema,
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
  date: dateInputSchema,
  guide: z.string().max(GUIDE_LIMIT),
  origin: z.string().max(TEXT_LIMIT),
  destination: z.string().max(TEXT_LIMIT),
  product: z.string().max(TEXT_LIMIT),
  weight: nullableAmountSchema,
  startOdometer: nullableAmountSchema,
  endOdometer: nullableAmountSchema,
  fuelLoads: z.array(fuelLoadInputSchema).optional(),
  advances: z.array(advanceInputSchema).optional(),
  departure: timeInputSchema,
  arrival: timeInputSchema,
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
