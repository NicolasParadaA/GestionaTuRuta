export type SeedFuelPaymentMethod = 'cash' | 'shell' | 'copec'

export type SeedFuelLoad = {
  id: string
  odometer: number | null
  liters: number | null
  amount: number | null
  paymentMethod?: SeedFuelPaymentMethod | null
  fuelDate?: string | null
  fuelGuide?: string | null
  creditPaid?: boolean
  creditPaidAt?: string | null
}

export type SeedAdvanceCategory = 'toll' | 'parts' | 'food' | 'fares' | 'fuel' | 'other'

export type SeedAdvance = {
  id: string
  date: string
  concept: string
  amount: number | null
  /** Categoría del catálogo de abonos (incluye `fuel`, «Combustible (efectivo)»); `null` solo para abonos históricos simulados. */
  category: SeedAdvanceCategory | null
}

export type SeedExpense = {
  id: string
  tripId: string
  date: string
  concept: string
  amount: number | null
  category: 'toll' | 'parts' | 'food' | 'fares' | 'other'
  needsReview: boolean
}

export type SeedTrip = {
  id: string
  finished: boolean
  updatedAt: string
  date: string
  deliveryDate: string | null
  freightValue: number | null
  guide: string
  origin: string
  destination: string
  product: string
  weight: number | null
  startOdometer: number | null
  endOdometer: number | null
  fuelLoads: readonly SeedFuelLoad[]
  departure: string
  arrival: string
  notes: string
  advances: readonly SeedAdvance[]
}

/** Un flete completo con la forma que leen las pantallas y el editor. */
export function seedTrip(overrides: Partial<SeedTrip> = {}): SeedTrip {
  return {
    id: 'flete',
    finished: false,
    updatedAt: '',
    date: '',
    deliveryDate: null,
    freightValue: null,
    guide: '',
    origin: '',
    destination: '',
    product: '',
    weight: null,
    startOdometer: null,
    endOdometer: null,
    fuelLoads: [],
    departure: '',
    arrival: '',
    notes: '',
    advances: [],
    ...overrides,
  }
}

/** Descripción por defecto de un gasto «Otros» sembrado sin descripción explícita. */
export const defaultSeedOtherExpenseDescription = 'Descripción del gasto Otros'

/** Un gasto guardado con los campos nuevos de S8 y S12. */
export function seedExpense(overrides: Partial<SeedExpense> = {}): SeedExpense {
  const base: SeedExpense = {
    id: 'gasto',
    tripId: 'flete',
    date: '',
    concept: '',
    amount: null,
    category: 'other',
    needsReview: false,
    ...overrides,
  }
  if (
    base.category === 'other' &&
    base.concept.trim() === '' &&
    overrides.concept === undefined
  ) {
    return { ...base, concept: defaultSeedOtherExpenseDescription }
  }
  return base
}

