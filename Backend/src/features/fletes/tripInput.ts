import { z } from 'zod'
import {
  ADVANCES_MAX,
  FUEL_GUIDE_LIMIT,
  FUEL_LOADS_MAX,
  NOTES_LIMIT,
  TEXT_LIMIT,
  UPDATED_AT_LIMIT,
  dateInputSchema,
  fuelPaymentMethodSchema,
  idInputSchema,
  isContentfulFuelLoad,
  isIsoTimestamp,
  isNotFutureDate,
  normalizeFuelGuide,
  nullableAmountSchema,
  nullableDateInputSchema,
  refineUniqueIds,
  timeInputSchema,
  type FuelPaymentMethod,
} from './validation.js'

/** Tope de guía del flete alineado con `Frontend/src/features/fletes/ui/fieldLimits.ts`. */
const GUIDE_LIMIT = 40

const fuelDateInputSchema = z
  .string()
  .refine(isNotFutureDate, { message: 'Invalid date' })
  .nullable()

const fuelGuideInputSchema = z
  .string()
  .trim()
  .max(FUEL_GUIDE_LIMIT, { message: 'Invalid fuel guide' })
  .nullable()

const fuelCreditPaidAtInputSchema = z
  .string()
  .refine(isIsoTimestamp, { message: 'Invalid timestamp' })
  .nullable()

const fuelLoadCommonFields = {
  id: idInputSchema,
  odometer: nullableAmountSchema,
  liters: nullableAmountSchema,
  amount: nullableAmountSchema,
  paymentMethod: fuelPaymentMethodSchema.nullable().default(null),
  fuelDate: fuelDateInputSchema,
  fuelGuide: fuelGuideInputSchema,
}

/** Carga del alta: los campos nuevos omitidos se resuelven a null/false. */
const fuelLoadInputSchema = z.object({
  ...fuelLoadCommonFields,
  fuelDate: fuelDateInputSchema.default(null),
  fuelGuide: fuelGuideInputSchema.default(null),
  creditPaid: z.boolean().default(false),
  creditPaidAt: fuelCreditPaidAtInputSchema.default(null),
})

/**
 * Carga de la actualización: los campos de crédito omitidos quedan ausentes
 * para que el repositorio conserve el estado de pago existente por id.
 */
const fuelLoadUpdateInputSchema = z.object({
  ...fuelLoadCommonFields,
  fuelDate: fuelDateInputSchema.default(null),
  fuelGuide: fuelGuideInputSchema.default(null),
  creditPaid: z.boolean().optional(),
  creditPaidAt: fuelCreditPaidAtInputSchema.optional(),
})

/** Un abono del flete; fecha, concepto y monto toleran el vacío. */
const advanceInputSchema = z.object({
  id: idInputSchema,
  date: dateInputSchema,
  concept: z.string().max(TEXT_LIMIT),
  amount: nullableAmountSchema,
})

type FuelLoadRefineInput = {
  id: string
  odometer: number | null
  liters: number | null
  amount: number | null
  paymentMethod: FuelPaymentMethod | null
  fuelDate?: string | null | undefined
  fuelGuide?: string | null | undefined
  creditPaid?: boolean | undefined
  creditPaidAt?: string | null | undefined
}

function refineFuelLoadContent(
  fuelLoads: readonly FuelLoadRefineInput[] | undefined,
  ctx: z.RefinementCtx,
): void {
  if (fuelLoads === undefined) return

  fuelLoads.forEach((load, index) => {
    if (!isContentfulFuelLoad(load)) return

    if (load.paymentMethod === null) {
      ctx.addIssue({
        code: 'custom',
        path: ['fuelLoads', index, 'paymentMethod'],
        message: 'Fuel load payment method is required',
      })
    }
    if (load.fuelDate === null || load.fuelDate === undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['fuelLoads', index, 'fuelDate'],
        message: 'Fuel load date is required',
      })
    }
    if (normalizeFuelGuide(load.fuelGuide) === null) {
      ctx.addIssue({
        code: 'custom',
        path: ['fuelLoads', index, 'fuelGuide'],
        message: 'Fuel load guide is required',
      })
    }
  })
}

function refineTripChildren(
  input: {
    fuelLoads?: readonly FuelLoadRefineInput[] | undefined
    advances?: readonly { id: string }[] | undefined
  },
  ctx: z.RefinementCtx,
): void {
  refineUniqueIds(input.fuelLoads, 'fuelLoads', ctx)
  refineFuelLoadContent(input.fuelLoads, ctx)
  refineUniqueIds(input.advances, 'advances', ctx)
}

const tripCoreFields = {
  updatedAt: z.string().max(UPDATED_AT_LIMIT),
  date: dateInputSchema,
  deliveryDate: nullableDateInputSchema.default(null),
  freightValue: nullableAmountSchema.default(null),
  guide: z.string().max(GUIDE_LIMIT),
  origin: z.string().max(TEXT_LIMIT),
  destination: z.string().max(TEXT_LIMIT),
  product: z.string().max(TEXT_LIMIT),
  weight: nullableAmountSchema,
  startOdometer: nullableAmountSchema,
  endOdometer: nullableAmountSchema,
  advances: z.array(advanceInputSchema).max(ADVANCES_MAX).optional(),
  departure: timeInputSchema,
  arrival: timeInputSchema,
  notes: z.string().max(NOTES_LIMIT),
}

/**
 * Entrada del alta de fletes: los campos del núcleo de `TripRecord`, sus
 * cargas de combustible y sus abonos opcionales.
 *
 * Un flete se puede guardar casi vacío: los textos admiten `''`, las fechas y horas
 * admiten `''` o su formato válido y los números admiten `null`. La clave anidada
 * que todavía no vive en la base (`expenses`) se descarta sin rechazar el payload
 * del frontend.
 */
export const tripInputSchema = z
  .object({
    id: idInputSchema,
    ...tripCoreFields,
    fuelLoads: z.array(fuelLoadInputSchema).max(FUEL_LOADS_MAX).optional(),
  })
  .superRefine(refineTripChildren)

/**
 * Entrada de la actualización de fletes: el núcleo tiene las mismas reglas que
 * el alta, pero el id llega por la ruta. Si el body trae un id, se descarta
 * para que nunca reemplace al de la URL.
 */
export const tripUpdateInputSchema = z
  .object({
    ...tripCoreFields,
    fuelLoads: z.array(fuelLoadUpdateInputSchema).max(FUEL_LOADS_MAX).optional(),
  })
  .superRefine(refineTripChildren)

/** Entrada de `PUT /trips/:id/finished`: el flag booleano de terminado. */
export const tripFinishedInputSchema = z.object({
  finished: z.boolean(),
})

/** Entrada de `PUT /trips/:tripId/fuel-loads/:loadId/credit`. */
export const fuelCreditInputSchema = z
  .object({
    paid: z.boolean(),
    paidAt: fuelCreditPaidAtInputSchema.optional(),
  })
  .superRefine((input, ctx) => {
    if (input.paid && typeof input.paidAt !== 'string') {
      ctx.addIssue({
        code: 'custom',
        path: ['paidAt'],
        message: 'paidAt is required when paid is true',
      })
    }
  })

export type TripUpdateInput = z.infer<typeof tripUpdateInputSchema>
export type TripFinishedInput = z.infer<typeof tripFinishedInputSchema>
export type FuelCreditInput = z.infer<typeof fuelCreditInputSchema>
