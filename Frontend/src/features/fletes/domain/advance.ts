/**
 * An advance («abono») the company makes for one trip: money handed over to cover that trip's
 * expenses —tolls, fuel, food— while the driver is on the road.
 *
 * An advance belongs to a trip and to nothing else: the company deposits money for a specific
 * run, so the record lives inside the trip it paid for. Adding these up —advances minus
 * expenses— is the global balance of a later story, not something this record knows about.
 *
 * Los tres datos toleran el vacío igual que los del flete: `date` y `concept` guardan `''` y no
 * `undefined`, para que el JSON de `localStorage` no pierda la clave, y `amount` es
 * `number | null` por la misma razón que los kilos —`''` es «no lo completé» y `0` sería un
 * depósito de cero pesos—.
 */
export type Advance = {
  /** Stable identity, generated once when the advance is noted; it is what corrección y borrado buscan. */
  id: string
  /** `YYYY-MM-DD`, exactly as the native date input reports it; `''` while unknown. */
  date: string
  /** What the money was for, in the driver's words: «Peaje y petróleo». */
  concept: string
  /** Pesos recibidos, or `null` while the amount has not been written down. */
  amount: number | null
}

/** Si el abono tiene algo escrito; una fila entera vacía se descarta al guardar. */
export const isContentfulAdvance = (
  advance: Pick<Advance, 'date' | 'concept' | 'amount'>,
): boolean => advance.date !== '' || advance.concept !== '' || advance.amount !== null
