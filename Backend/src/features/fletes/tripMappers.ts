import type { advances, fuelLoads, trips } from './tripSchema.js'
import type { AdvanceCategory, FuelPaymentMethod } from './validation.js'

/** Una carga de combustible tal como la expone la API, sin `tripId` ni `position`. */
export type FuelLoadRecord = {
  id: string
  odometer: number | null
  liters: number | null
  amount: number | null
  paymentMethod: FuelPaymentMethod | null
  fuelDate: string | null
  fuelGuide: string | null
  creditPaid: boolean
  creditPaidAt: string | null
}

/**
 * Carga aceptada en escrituras de flete. Los campos nuevos son opcionales para
 * conservar el estado de pago existente por id en actualizaciones.
 */
export type FuelLoadWriteInput = {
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

/** Un abono tal como lo expone la API, sin `tripId` ni `position`. */
export type AdvanceRecord = {
  id: string
  date: string
  category: AdvanceCategory | null
  concept: string
  amount: number | null
}

/** Un flete guardado con sus cargas de combustible y abonos en orden de `position`. */
export type TripRecord = Omit<typeof trips.$inferSelect, 'deletedAt' | 'userId'> & {
  fuelLoads: FuelLoadRecord[]
  advances: AdvanceRecord[]
}

type FuelLoadRow = typeof fuelLoads.$inferSelect
type AdvanceRow = typeof advances.$inferSelect
export type TripRow = typeof trips.$inferSelect

export function toFuelLoad(
  row: Pick<
    FuelLoadRow,
    | 'id'
    | 'odometer'
    | 'liters'
    | 'amount'
    | 'paymentMethod'
    | 'fuelDate'
    | 'fuelGuide'
    | 'creditPaid'
    | 'creditPaidAt'
  >,
): FuelLoadRecord {
  return {
    id: row.id,
    odometer: row.odometer,
    liters: row.liters,
    amount: row.amount,
    paymentMethod: row.paymentMethod,
    fuelDate: row.fuelDate,
    fuelGuide: row.fuelGuide,
    creditPaid: row.creditPaid,
    creditPaidAt: row.creditPaidAt,
  }
}

export function toAdvance(
  row: Pick<AdvanceRow, 'id' | 'date' | 'category' | 'concept' | 'amount'>,
): AdvanceRecord {
  return {
    id: row.id,
    date: row.date,
    category: row.category,
    concept: row.concept,
    amount: row.amount,
  }
}

export function toTripRecord(
  stored: TripRow,
  tripFuelLoads: FuelLoadRecord[],
  tripAdvances: AdvanceRecord[],
): TripRecord {
  const { deletedAt: _deletedAt, userId: _userId, ...core } = stored
  return {
    ...core,
    fuelLoads: tripFuelLoads,
    advances: tripAdvances,
  }
}

export function requireDeletedAt(stored: TripRow): string {
  if (stored.deletedAt === null) {
    throw new Error(`Trashed trip ${stored.id} is missing deletedAt`)
  }
  return stored.deletedAt
}
