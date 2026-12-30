import { expenseCategoryLabels } from './expenseCategories'

/**
 * An advance («abono») the company makes for one trip: money handed over to cover that trip's
 * expenses —tolls, fuel, food— while the driver is on the road.
 *
 * An advance belongs to a trip and to nothing else: the company deposits money for a specific
 * run, so the record lives inside the trip it paid for. Adding these up —advances minus
 * expenses— is the global balance of a later story, not something this record knows about.
 *
 * Los datos toleran el vacío igual que los del flete: `date` y `concept` guardan `''` y no
 * `undefined`, para que el JSON de la API no pierda la clave; `amount` es `number | null` por la
 * misma razón que los kilos. `category` es `null` en borradores nuevos e históricos sin categoría,
 * nunca se coacciona a `other`.
 */
export type Advance = {
  /** Stable identity, generated once when the advance is noted; it is what corrección y borrado buscan. */
  id: string
  /** `YYYY-MM-DD`, exactly as the native date input reports it; `''` while unknown. */
  date: string
  /** What the money was for, in the driver's words: «Peaje y petróleo», o la descripción de Otros. */
  concept: string
  /** Pesos recibidos, or `null` while the amount has not been written down. */
  amount: number | null
  /**
   * Categoría del abono, o `null` en borradores e históricos sin categoría. La UI muestra el
   * placeholder deshabilitado cuando es `null`.
   */
  category: AdvanceCategory | null
}

/** Categoría de abono «Combustible (efectivo)», además del catálogo de gastos. */
export type AdvanceCategory = 'toll' | 'parts' | 'food' | 'fares' | 'fuel' | 'other'

/** Las categorías de abono en el orden en que se ofrecen. */
export const advanceCategories: readonly AdvanceCategory[] = [
  'toll',
  'parts',
  'food',
  'fares',
  'fuel',
  'other',
]

/** Etiquetas visibles de las categorías de abono; `fuel` aclara que es combustible en efectivo. */
export const advanceCategoryLabels: Record<AdvanceCategory, string> = {
  ...expenseCategoryLabels,
  fuel: 'Combustible (efectivo)',
}

/** Si el valor pertenece al catálogo de categorías de abono. */
export function isAdvanceCategory(value: unknown): value is AdvanceCategory {
  return (
    typeof value === 'string' &&
    (advanceCategories as readonly string[]).includes(value)
  )
}

/** Texto visible de la opción deshabilitada y preseleccionada de un abono nuevo. */
export const advanceCategoryPlaceholder = 'Selecciona una categoría'

/** Mensaje de validación cuando un abono con contenido todavía no tiene categoría real. */
export const advanceCategoryRequiredMessage = 'Selecciona una categoría para el abono'

/** Largo máximo de la descripción obligatoria de un abono de categoría «Otros». */
export const otherAdvanceDescriptionMaxLength = 120

/** Mensaje exacto de validación cuando falta la descripción de un abono «Otros». */
export const otherAdvanceDescriptionRequiredMessage =
  'Completa la descripción del abono Otros'

/** Mensaje de validación cuando la descripción de «Otros» supera el largo permitido. */
export const otherAdvanceDescriptionTooLongMessage =
  'La descripción del abono Otros no puede superar los 120 caracteres.'

/** Lee una categoría de abono guardada o escrita a mano; fuera del catálogo queda `null`. */
export function normalizeAdvanceCategory(value: unknown): AdvanceCategory | null {
  return isAdvanceCategory(value) ? value : null
}

/** Si el abono tiene una categoría vigente del catálogo de abonos. */
export function hasAdvanceCategory(advance: {
  category?: Advance['category'] | undefined
}): boolean {
  return isAdvanceCategory(advance.category)
}

type AdvanceCoreInput = Pick<Advance, 'date' | 'concept' | 'amount'> & {
  category?: Advance['category']
}

/** Si el abono tiene algo escrito; una fila entera vacía se descarta al guardar. */
export const isContentfulAdvance = (advance: AdvanceCoreInput): boolean =>
  advance.date !== '' ||
  advance.concept !== '' ||
  advance.amount !== null ||
  advance.category != null

/** Error de categoría de un abono con contenido: vacío en placeholder vacío y categorías reales. */
export function advanceCategoryErrorOf(advance: AdvanceCoreInput): string | null {
  if (!isContentfulAdvance(advance)) return null
  return hasAdvanceCategory({ category: advance.category })
    ? null
    : advanceCategoryRequiredMessage
}

/** Ids de abonos con contenido sin categoría real, en su orden. */
export function invalidAdvanceCategoryIdsOf(
  advances: readonly (AdvanceCoreInput & { id: string })[],
): string[] {
  return advances
    .filter((advance) => advanceCategoryErrorOf(advance) !== null)
    .map((advance) => advance.id)
}

/** Si la descripción de «Otros» cumple el largo obligatorio: recortada, de 1 a 120 caracteres. */
export function isValidOtherAdvanceDescription(value: string): boolean {
  if (typeof value !== 'string') return false
  const text = value.trim()
  return text.length >= 1 && text.length <= otherAdvanceDescriptionMaxLength
}

/** La descripción de «Otros» tal como se guarda: sin espacios en los extremos. */
export const normalizeOtherAdvanceDescription = (value: string): string => value.trim()

/**
 * Error de validación de la descripción de un abono: solo aplica a categoría `other`; el resto de
 * las categorías conserva su `concept` legado como esté.
 */
export function otherAdvanceDescriptionErrorOf(advance: {
  category?: Advance['category'] | undefined
  concept: string
}): string | null {
  if (advance.category !== 'other') return null
  const text = (advance.concept ?? '').trim()
  if (text === '') return otherAdvanceDescriptionRequiredMessage
  if (text.length > otherAdvanceDescriptionMaxLength) {
    return otherAdvanceDescriptionTooLongMessage
  }
  return null
}

/** Ids de abonos «Otros» cuya descripción está vacía o excede el largo permitido. */
export function invalidOtherAdvanceDescriptionIdsOf(
  advances: readonly ({
    id: string
    concept: string
    category?: Advance['category'] | undefined
  })[],
): string[] {
  return advances
    .filter((advance) => otherAdvanceDescriptionErrorOf(advance) !== null)
    .map((advance) => advance.id)
}

/** Concepto que se envía a la API: recorta «Otros» y conserva intacto el de otras categorías. */
export function advanceConceptForSaveOf(
  advance: Pick<Advance, 'category' | 'concept'>,
): string {
  return advance.category === 'other'
    ? normalizeOtherAdvanceDescription(advance.concept)
    : advance.concept
}
