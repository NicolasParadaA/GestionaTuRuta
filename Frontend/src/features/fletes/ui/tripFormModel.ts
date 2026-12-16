import { formatDecimal, parseDecimal } from '../../../lib/number'
import type { Advance } from '../domain/advance'
import type { Expense } from '../domain/expense'
import type { FuelLoad } from '../domain/fuelLoad'
import type { Trip } from '../domain/trip'
import { hasAdvanceContent, hasFuelLoadContent } from './formDrafts'

/** Los campos de texto del flete que se leen con `saved(field)`: todos menos la fecha y los kilos. */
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
 * that silence into `null` instead of the `NaN` of a failed parse. The weight is parsed here
 * and nowhere else: it is the only quantity of the nine fields, and the domain keeps a number.
 *
 * La identidad entra por parámetro y no se genera aquí: al anotar un flete nuevo es una recién
 * creada, y al corregir uno guardado es la que ese flete ya tenía.
 *
 * Los abonos llegan en estado y no del `FormData`: son una lista, y una fila que quedó entera vacía
 * se descarta aquí, para que un flete sin abonos no guarde filas en blanco.
 *
 * Los gastos **no** entran acá: desde la Historia 3b no viven en el flete. Llegan como parámetro
 * porque el campo `expenses` del flete sigue existiendo como heredado, y guardar el flete **no
 * puede vaciarlo**: es el único lugar donde están los gastos de quien todavía no migró —o de quien
 * no pudo, porque el almacén estaba lleno—, y borrarlos acá los perdería para siempre. La migración
 * es la única que lo vacía, y solo después de haber copiado.
 */
export function readTrip(
  form: HTMLFormElement,
  id: string,
  advances: readonly Advance[],
  legacyExpenses: readonly Expense[],
  fuelLoads: readonly FuelLoad[],
): Trip {
  const data = new FormData(form)
  const text = (field: string): string => {
    const value = data.get(field)
    return typeof value === 'string' ? value : ''
  }

  return {
    id,
    updatedAt: new Date().toISOString(),
    date: text('date'),
    guide: text('guide'),
    origin: text('origin'),
    destination: text('destination'),
    product: text('product'),
    weight: parseDecimal(text('weight')),
    startOdometer: parseDecimal(text('startOdometer')),
    endOdometer: parseDecimal(text('endOdometer')),
    fuelLoads: fuelLoads.filter(hasFuelLoadContent),
    departure: text('departure'),
    arrival: text('arrival'),
    notes: text('notes'),
    advances: advances.filter(hasAdvanceContent),
    expenses: [...legacyExpenses],
  }
}

/** El número guardado tal como se muestra en un campo, o `''` cuando todavía no hay valor. */
export const formatSavedNumber = (value: number | null): string =>
  value === null ? '' : formatDecimal(value)
