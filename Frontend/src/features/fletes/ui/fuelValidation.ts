import {
  duplicateFuelGuideLabel,
  duplicateFuelGuideLoadIdsOf,
  invalidFuelDateLabel,
  invalidFuelGuideLabel,
  isContentfulFuelLoad,
  isValidFuelDate,
  isValidFuelGuide,
  missingFuelCreditFieldLabel,
  type FuelLoad,
} from '../domain/fuelLoad'

/** Errores visibles de los dos campos obligatorios de una carga. */
export type FuelLoadFieldErrors = {
  fuelDate: string | null
  fuelGuide: string | null
}

export type FuelLoadValidation = {
  /** Errores por identidad de carga; las filas vacías no aparecen. */
  rowErrors: Readonly<Record<string, FuelLoadFieldErrors>>
  /** Cargas con fecha vacía, inválida o futura, en el orden de la lista. */
  fuelDateInvalidIds: string[]
  /** Cargas con guía vacía o fuera de 1-40 caracteres, en el orden de la lista. */
  fuelGuideInvalidIds: string[]
  /** Cargas con guía repetida dentro del flete, en el orden de la lista. */
  fuelGuideDuplicateIds: string[]
}

/**
 * Valida fecha de carga, guía y duplicados de todas las cargas con contenido del flete.
 *
 * La fila vacía que abre el editor no participa: solo las cargas históricas o las que el chofer
 * ya empezó a llenar exigen fecha real no futura y guía de 1-40 caracteres única dentro del flete.
 */
export function fuelLoadValidationOf(loads: readonly FuelLoad[]): FuelLoadValidation {
  const duplicateIds = new Set(duplicateFuelGuideLoadIdsOf(loads))
  const rowErrors: Record<string, FuelLoadFieldErrors> = {}
  const fuelDateInvalidIds: string[] = []
  const fuelGuideInvalidIds: string[] = []
  const fuelGuideDuplicateIds: string[] = []

  for (const load of loads) {
    if (!isContentfulFuelLoad(load)) continue
    const date = load.fuelDate ?? ''
    const guide = load.fuelGuide ?? ''
    const dateEmpty = date.trim() === ''
    const dateInvalid = !isValidFuelDate(date)
    const guideEmpty = guide.trim() === ''
    const guideInvalid = !isValidFuelGuide(guide)
    const guideDuplicate = duplicateIds.has(load.id)

    if (dateInvalid) fuelDateInvalidIds.push(load.id)
    if (guideInvalid) fuelGuideInvalidIds.push(load.id)
    if (guideDuplicate) fuelGuideDuplicateIds.push(load.id)

    const fuelDate = dateEmpty
      ? missingFuelCreditFieldLabel
      : dateInvalid
        ? invalidFuelDateLabel
        : null
    const fuelGuide = guideEmpty
      ? missingFuelCreditFieldLabel
      : guideInvalid
        ? invalidFuelGuideLabel
        : guideDuplicate
          ? duplicateFuelGuideLabel
          : null

    if (fuelDate !== null || fuelGuide !== null) {
      rowErrors[load.id] = { fuelDate, fuelGuide }
    }
  }

  return { rowErrors, fuelDateInvalidIds, fuelGuideInvalidIds, fuelGuideDuplicateIds }
}

/** Mensaje es-CL de una fecha de carga inválida o ausente, para los avisos del editor. */
export function fuelDateErrorMessageOf(load: FuelLoad | undefined): string | null {
  if (load === undefined) return null
  const date = (load.fuelDate ?? '').trim()
  if (date === '') return 'Falta completar la fecha de carga.'
  return 'Fecha inválida: la fecha de carga debe ser una fecha real y no futura.'
}

/** Mensaje es-CL de una guía de carga inválida o ausente, para los avisos del editor. */
export function fuelGuideErrorMessageOf(load: FuelLoad | undefined): string | null {
  if (load === undefined) return null
  const guide = (load.fuelGuide ?? '').trim()
  if (guide === '') return 'Falta completar el número de guía.'
  return 'Máximo 40 caracteres: revisa el número de guía de la carga.'
}

/** Mensaje es-CL de una guía repetida dentro del flete. */
export const duplicateFuelGuideMessage =
  'Guía duplicada: los números de guía no pueden repetirse dentro del mismo flete.'
