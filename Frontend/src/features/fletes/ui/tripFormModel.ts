import { formatDecimal, parseDecimal } from '../../../shared/lib/number'
import { isContentfulAdvance, type Advance } from '../domain/advance'
import type { Expense } from '../domain/expense'
import { isContentfulFuelLoad, type FuelLoad } from '../domain/fuelLoad'
import { freightValueOfInput } from '../domain/freightProfit'
import type { Trip } from '../domain/trip'
import { savedWeightKilograms, type SavedWeight } from '../domain/tripWeight'

/** Los campos de texto del flete que se leen con `saved(field)`: todos menos la fecha y el peso. */
export type TextField =
  | 'guide'
  | 'origin'
  | 'destination'
  | 'product'
  | 'departure'
  | 'arrival'
  | 'notes'

/**
 * Builds a `Trip` from the form's own values, which are tagged with the field names of the
 * domain. Every control is a text control reading `''` when empty, and `parseDecimal` turns
 * that silence into `null` instead of the `NaN` of a failed parse. El peso llega escrito en
 * toneladas y se guarda en kilos; si el campo no se tocó, se conserva el valor crudo guardado.
 *
 * La identidad entra por parámetro y no se genera aquí: al anotar un flete nuevo es una recién
 * creada, y al corregir uno guardado es la que ese flete ya tenía.
 *
 * Los abonos llegan en estado y no del `FormData`: son una lista, y una fila que quedó entera vacía
 * se descarta aquí, para que un flete sin abonos no guarde filas en blanco.
 *
 * Los gastos **no** entran acá: desde la Historia 3b viven en su propia lista y se guardan con
 * `replaceForTripInApi`. El campo heredado `expenses` del flete se conserva tal como llegó —la API
 * lo entrega vacío— para no alterar la forma del dominio.
 */
export function readTrip(
  form: HTMLFormElement,
  id: string,
  advances: readonly Advance[],
  legacyExpenses: readonly Expense[],
  fuelLoads: readonly FuelLoad[],
  finished: boolean = false,
  savedWeight: SavedWeight = { text: '', kilograms: null },
): Trip {
  const data = new FormData(form)
  const text = (field: string): string => {
    const value = data.get(field)
    return typeof value === 'string' ? value : ''
  }
  const deliveryDate = text('deliveryDate')

  return {
    id,
    finished,
    updatedAt: new Date().toISOString(),
    date: text('date'),
    deliveryDate: deliveryDate === '' ? null : deliveryDate,
    freightValue: freightValueOfInput(text('freightValue')),
    guide: text('guide'),
    origin: text('origin'),
    destination: text('destination'),
    product: text('product'),
    weight: savedWeightKilograms(text('weight'), savedWeight),
    startOdometer: parseDecimal(text('startOdometer')),
    endOdometer: parseDecimal(text('endOdometer')),
    fuelLoads: fuelLoads.filter(isContentfulFuelLoad),
    departure: text('departure'),
    arrival: text('arrival'),
    notes: text('notes'),
    advances: advances.filter(isContentfulAdvance),
    expenses: [...legacyExpenses],
  }
}

/** El número guardado tal como se muestra en un campo, o `''` cuando todavía no hay valor. */
export const formatSavedNumber = (value: number | null): string =>
  value === null ? '' : formatDecimal(value)
