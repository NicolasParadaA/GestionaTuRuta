import type { Advance } from './advance'
import type { Expense } from './expense'
import type { FuelLoad } from './fuelLoad'

/**
 * A trip as the notebook keeps it: a loose record the driver fills in as the trip advances.
 *
 * Every field tolerates emptiness, because CA1 accepts a trip saved with nothing typed in.
 * Text fields hold `''` rather than `undefined`: the empty value survives the JSON round trip
 * through the API unchanged and the list can read every field without narrowing.
 */

export type Trip = {
  /** Stable identity, generated once when the trip is saved for the first time. */
  id: string
  /** Si el flete se marcó como terminado; un flete terminado queda en solo lectura hasta reabrirlo. */
  finished: boolean
  /**
   * Momento ISO del último guardado, o `''` en un flete guardado antes de que existiera el campo.
   *
   * El formulario lo regenera con la hora local actual en cada guardado; los repositorios lo leen
   * y lo conservan tal como está, sin inventarle una marca a un flete legado.
   */
  updatedAt: string
  /** `YYYY-MM-DD`, exactly as the native date input reports it; `''` while unknown. */
  date: string
  /** Fecha de entrega real `YYYY-MM-DD`, o `null` mientras falte; no tiene relación con `date`. */
  deliveryDate: string | null
  /**
   * Valor del flete en CLP, o `null` mientras falte (también en fletes históricos).
   *
   * Se guarda como número o `null`, igual que el peso; para terminar un flete debe ser mayor a
   * cero, pero un borrador puede guardarlo vacío o en cero.
   */
  freightValue: number | null
  guide: string
  origin: string
  destination: string
  product: string
  /**
   * Load weight in kilos, or `null` when it has not been weighed yet.
   *
   * `number | null` and not `number | ''`: the weight is the one quantity among the nine
   * fields, so it is parsed once, at the UI boundary, and the domain keeps a number. `null`
   * says «no lo sé todavía»; `0` would claim a real weight of zero kilos. `undefined` is not
   * used because `JSON.stringify` drops the key, so the field would vanish from storage. La UI
   * lo muestra y edita en toneladas (`25,25 toneladas`); la conversión a kilos queda aquí.
   */
  weight: number | null
  /**
   * Odómetro inicial y final del viaje en kilómetros, o `null` mientras falten.
   *
   * Igual que `weight`, la cantidad se guarda como número o `null`; el texto del formulario se
   * convierte en la frontera de la UI. Un flete anterior a la Historia 5 no trae estas claves y se
   * lee con ambos odómetros en `null`.
   */
  startOdometer: number | null
  endOdometer: number | null
  /**
   * Las cargas de combustible del viaje, en el orden en que se anotaron.
   *
   * Un flete anterior a la Historia 5 no trae la clave y se lee con `[]`, igual que los abonos;
   * un flete nuevo guarda `[]` aunque todavía no tenga cargas.
   */
  fuelLoads: FuelLoad[]
  departure: string
  arrival: string
  notes: string
  /**
   * The advances («abonos») the company made for this trip, in the order they were noted.
   *
   * Viven dentro del flete —y no en una lista aparte— porque el abono pertenece a un viaje: el
   * saldo global de abonos menos gastos es la historia 4, no esta. Un flete sin abonos guarda
   * `[]`, no `undefined`, por la misma razón que los campos de texto guardan `''`: la lista se
   * lee sin preguntar si el campo existe, y el flete que ya estaba guardado antes de esta
   * historia se lee como un flete sin abonos.
   */
  advances: Advance[]
  /**
   * **Campo heredado.** Los gastos que la Historia 3a guardaba dentro del flete.
   *
   * Desde la Historia 3b los gastos son una lista propia y cada gasto lleva el `tripId` del viaje
   * al que pertenece; las pantallas los leen de la API (`GET /expenses`). La API no devuelve gastos
   * dentro del flete y esta lista llega siempre `[]`; se conserva solo con la forma del dominio.
   */
  expenses: Expense[]
}

/** A trashed trip as returned by `GET /trips/trash`, with its deletion time and preserved expenses. */
export type TrashedTrip = Trip & {
  deletedAt: string
  expenses: Expense[]
}
