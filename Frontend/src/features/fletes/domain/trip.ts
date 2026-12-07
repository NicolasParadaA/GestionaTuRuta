/**
 * A trip as the notebook keeps it: a loose record the driver fills in as the trip advances.
 *
 * Every field tolerates emptiness, because CA1 accepts a trip saved with nothing typed in.
 * Text fields hold `''` rather than `undefined`: the empty value survives the JSON round trip
 * through `localStorage` unchanged and the list can read every field without narrowing.
 */

export type Trip = {
  /** Stable identity, generated once when the trip is saved for the first time. */
  id: string
  /** `YYYY-MM-DD`, exactly as the native date input reports it; `''` while unknown. */
  date: string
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
   * used because `JSON.stringify` drops the key, so the field would vanish from storage.
   */
  weight: number | null
  departure: string
  arrival: string
  notes: string
}
