import type { advances, fuelLoads, trips } from './tripSchema.js'
import type { FuelPaymentMethod } from './validation.js'

/** Una carga de combustible tal como la expone la API, sin `tripId` ni `position`. */
export type FuelLoadRecord = {
  id: string
  odometer: number | null
  liters: number | null
  amount: number | null
  paymentMethod: FuelPaymentMethod | null
}

/** Un abono tal como lo expone la API, sin `tripId` ni `position`. */
export type AdvanceRecord = {
  id: string
  date: string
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
  row: Pick<FuelLoadRow, 'id' | 'odometer' | 'liters' | 'amount' | 'paymentMethod'>,
): FuelLoadRecord {
  return {
    id: row.id,
    odometer: row.odometer,
    liters: row.liters,
    amount: row.amount,
    paymentMethod: row.paymentMethod,
  }
}

export function toAdvance(
  row: Pick<AdvanceRow, 'id' | 'date' | 'concept' | 'amount'>,
): AdvanceRecord {
  return {
    id: row.id,
    date: row.date,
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
