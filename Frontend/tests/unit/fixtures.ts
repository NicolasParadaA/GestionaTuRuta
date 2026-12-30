import type { Advance } from '../../src/features/fletes/domain/advance'
import type { Expense } from '../../src/features/fletes/domain/expense'
import type { FuelLoad } from '../../src/features/fletes/domain/fuelLoad'
import type { Trip } from '../../src/features/fletes/domain/trip'

export const sampleFuelLoad = (overrides: Partial<FuelLoad> = {}): FuelLoad => ({
  id: 'carga-1',
  odometer: null,
  liters: null,
  amount: null,
  paymentMethod: null,
  fuelDate: '',
  fuelGuide: '',
  creditPaid: false,
  creditPaidAt: null,
  ...overrides,
})

export const sampleAdvance = (overrides: Partial<Advance> = {}): Advance => ({
  id: 'abono-1',
  date: '',
  concept: '',
  amount: null,
  category: null,
  ...overrides,
})

export const sampleExpense = (overrides: Partial<Expense> = {}): Expense => ({
  id: 'gasto-1',
  tripId: 'flete-1',
  date: '',
  concept: '',
  amount: null,
  category: 'other',
  needsReview: false,
  ...overrides,
})

export const sampleTrip = (overrides: Partial<Trip> = {}): Trip => ({
  id: 'flete-1',
  finished: false,
  updatedAt: '',
  date: '2026-05-14',
  deliveryDate: null,
  freightValue: null,
  guide: '',
  origin: 'Santiago',
  destination: 'Rancagua',
  product: 'Áridos',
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
})
