/** Claves heredadas del navegador. */
export const tripsStorageKey = 'mi-cuaderno-de-ruta.fletes.v1'
export const expensesStorageKey = 'mi-cuaderno-de-ruta.gastos.v1'

export type SeedFuelLoad = {
  id: string
  odometer: number | null
  liters: number | null
  amount: number | null
}

export type SeedAdvance = {
  id: string
  date: string
  concept: string
  amount: number | null
}

export type SeedLegacyExpense = {
  id: string
  date: string
  concept: string
  amount: number | null
}

export type SeedExpense = {
  id: string
  tripId: string | null
  date: string
  concept: string
  amount: number | null
  category: 'fuel' | 'toll' | 'other'
  needsReview: boolean
}

export type SeedTrip = {
  id: string
  updatedAt: string
  date: string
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
  expenses: readonly SeedLegacyExpense[]
}

/** Un flete completo con la forma que leen las pantallas y el editor legado. */
export function seedTrip(overrides: Partial<SeedTrip> = {}): SeedTrip {
  return {
    id: 'flete',
    updatedAt: '',
    date: '',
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
    expenses: [],
    ...overrides,
  }
}

/** Un gasto guardado con los campos nuevos de S8. */
export function seedExpense(overrides: Partial<SeedExpense> = {}): SeedExpense {
  return {
    id: 'gasto',
    tripId: null,
    date: '',
    concept: '',
    amount: null,
    category: 'other',
    needsReview: false,
    ...overrides,
  }
}

/**
 * Un flete mínimo con la forma que todavía lee el editor local: sin `updatedAt` ni listas
 * anidadas. Se usa para pruebas transitorias de Historias 3 y 5–9.
 */
export function minimalLegacyTrip(
  base: { date: string; destination: string; id?: string },
  overrides: Record<string, unknown> = {},
) {
  return {
    id: base.id ?? 'flete-local-1',
    date: base.date,
    guide: '',
    origin: '',
    destination: base.destination,
    product: '',
    weight: null,
    departure: '',
    arrival: '',
    notes: '',
    ...overrides,
  }
}
