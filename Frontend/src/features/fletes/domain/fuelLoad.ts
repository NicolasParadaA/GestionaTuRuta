import { dateKeyOf, isDateOnly } from '../../../shared/lib/date'
import { parseDecimal } from '../../../shared/lib/number'

/** Canonical fuel payment method ids; the visible es-CL labels live below. */
export type FuelPaymentMethod = 'cash' | 'shell' | 'copec'

/** Los métodos de pago en el orden aprobado. */
export const fuelPaymentMethods: readonly FuelPaymentMethod[] = ['cash', 'shell', 'copec']

/** Etiquetas exactas visibles para cada método de pago. */
export const fuelPaymentMethodLabels: Record<FuelPaymentMethod, string> = {
  cash: 'Efectivo',
  shell: 'Shell (crédito)',
  copec: 'Copec (crédito)',
}

/** Texto visible de la opción deshabilitada y preseleccionada del método de pago. */
export const fuelPaymentMethodPlaceholder = 'Selecciona el método de pago'

/** Texto exacto para una carga histórica sin método de pago. */
export const missingFuelPaymentMethodLabel = 'Falta especificar'

/** Texto exacto para un dato de crédito que falta completar (S5/S11). */
export const missingFuelCreditFieldLabel = 'Falta completar'

/** Texto exacto para una guía duplicada dentro del mismo flete (S8). */
export const duplicateFuelGuideLabel = 'Guía duplicada'

/** Texto exacto para una fecha de carga inválida o futura (S8). */
export const invalidFuelDateLabel = 'Fecha inválida'

/** Texto exacto para una guía que supera el largo permitido (S8). */
export const invalidFuelGuideLabel = 'Máximo 40 caracteres'

/** Largo máximo del número de guía de combustible, ya sin espacios en los extremos. */
export const FUEL_GUIDE_MAX_LENGTH = 40

/** Aviso exacto de una carga a la que le faltan datos numéricos (p. ej. migrada). */
export const missingFuelDataWarning = 'Datos faltantes'

/** Lee un método de pago guardado o escrito a mano; solo los ids canónicos cuentan. */
export function normalizeFuelPaymentMethod(value: unknown): FuelPaymentMethod | null {
  return value === 'cash' || value === 'shell' || value === 'copec' ? value : null
}

/** Si el método de pago es de crédito (Shell o Copec), que se administran aparte. */
export function isCreditFuelPaymentMethod(
  method: unknown,
): method is 'shell' | 'copec' {
  return method === 'shell' || method === 'copec'
}

/** Opciones de los cálculos de combustible: por defecto los créditos quedan excluidos. */
export type CreditFuelOptions = {
  includeCreditFuel?: boolean
}

/** Si la carga usa un método de crédito (Shell o Copec). */
export const isCreditFuelLoad = (
  load: Pick<FuelLoad, 'paymentMethod'>,
): boolean => isCreditFuelPaymentMethod(load.paymentMethod)

/**
 * Cargas que participan de un cálculo. Por defecto excluye las de crédito (Shell/Copec); solo
 * Utilidad y los agregados que la alimentan piden `includeCreditFuel: true`.
 */
export function fuelLoadsForCalculationsOf<T extends Pick<FuelLoad, 'paymentMethod'>>(
  loads: readonly T[],
  options: CreditFuelOptions = {},
): T[] {
  return options.includeCreditFuel === true
    ? [...loads]
    : loads.filter((load) => !isCreditFuelLoad(load))
}

/**
 * Una carga de combustible anotada dentro de un flete: odómetro, litros, monto, método, fecha y
 * guía de la carga, y el estado de pago cuando el método es de crédito.
 *
 * Los datos numéricos toleran vacío (`null`): una carga incompleta se guarda igual, y el cálculo
 * de km/L la excluye hasta que se complete. El método también es nullable para cargas históricas;
 * se exige para terminar el flete. `fuelDate` y `fuelGuide` guardan `''` mientras falten y se
 * exigen para escribir el flete (S4/S8). `creditPaid` se conserva aunque el método cambie a
 * efectivo, para recuperar el mismo estado si vuelve a Shell/Copec (S10).
 */
export type FuelLoad = {
  /** Identidad estable generada una sola vez al crear la fila. */
  id: string
  /** Kilómetros que marcaba el odómetro al cargar, o `null` mientras falte. */
  odometer: number | null
  /** Litros cargados, o `null` mientras falte. */
  liters: number | null
  /** Monto pagado en CLP, o `null` mientras falte. */
  amount: number | null
  /** Método de pago canónico, o `null` en cargas históricas/migradas. */
  paymentMethod: FuelPaymentMethod | null
  /** Fecha real de carga `YYYY-MM-DD`, o `''` en cargas históricas que no la tienen. */
  fuelDate: string
  /** Número de guía de la carga ya sin espacios en los extremos, o `''` si falta. */
  fuelGuide: string
  /** Si la carga de crédito se marcó como pagada; por defecto `false`. */
  creditPaid: boolean
  /** Momento ISO del pago, o `null` mientras esté pendiente o sin fecha. */
  creditPaidAt: string | null
}

/** Si la carga tiene un método de pago canónico asignado. */
export const hasFuelPaymentMethod = (load: Pick<FuelLoad, 'paymentMethod'>): boolean =>
  load.paymentMethod !== null

/** Si a la carga le falta algún dato numérico (odómetro, litros o monto). */
export const fuelLoadHasMissingData = (load: FuelLoad): boolean =>
  load.odometer === null || load.liters === null || load.amount === null

/**
 * Si la carga tiene algo anotado, aunque sea un solo dato.
 *
 * La fila vacía que abre el editor no cuenta como carga: no hay registro de cargas mientras
 * odómetro, litros, monto y método sigan en `null` y no se haya escrito fecha, guía ni estado de
 * crédito. Basta uno escrito para que la carga exista.
 */
export const isContentfulFuelLoad = (load: FuelLoad): boolean =>
  load.odometer !== null ||
  load.liters !== null ||
  load.amount !== null ||
  load.paymentMethod !== null ||
  (typeof load.fuelDate === 'string' && load.fuelDate.trim() !== '') ||
  (typeof load.fuelGuide === 'string' && load.fuelGuide.trim() !== '') ||
  load.creditPaid === true ||
  (typeof load.creditPaidAt === 'string' && load.creditPaidAt !== '')

/**
 * Si la carga tiene sus tres datos completos.
 *
 * Una carga incompleta se guarda igual, pero el rendimiento del viaje la excluye hasta que tenga
 * odómetro, litros y monto: los tres son parte de una carga completa.
 */
export const isCompleteFuelLoad = (load: FuelLoad): boolean =>
  load.odometer !== null && load.liters !== null && load.amount !== null

/** Fecha real `YYYY-MM-DD` (no vacía) y no posterior al día local de `referenceDate`. */
export function isValidFuelDate(
  value: string,
  referenceDate: Date = new Date(),
): boolean {
  if (typeof value !== 'string' || !isDateOnly(value)) return false
  const today = dateKeyOf(referenceDate)
  return today !== '' && value <= today
}

/** Número de guía válido: texto recortado de 1 a 40 caracteres. */
export function isValidFuelGuide(value: string): boolean {
  if (typeof value !== 'string') return false
  const guide = value.trim()
  return guide.length >= 1 && guide.length <= FUEL_GUIDE_MAX_LENGTH
}

/** Normaliza la guía guardada/escrita quitando solo los espacios de los extremos. */
export const trimFuelGuide = (value: string): string => value.trim()

/**
 * Ids de las cargas que comparten guía dentro de un mismo flete, comparando sin distinguir
 * mayúsculas ni espacios en los extremos. Las guías vacías no cuentan como duplicadas.
 */
export function duplicateFuelGuideLoadIdsOf(
  loads: readonly Pick<FuelLoad, 'id' | 'fuelGuide'>[],
): string[] {
  const groups = new Map<string, string[]>()
  for (const load of loads) {
    const guide = (load.fuelGuide ?? '').trim().toLowerCase()
    if (guide === '') continue
    const ids = groups.get(guide)
    if (ids === undefined) groups.set(guide, [load.id])
    else ids.push(load.id)
  }

  const duplicates = new Set<string>()
  for (const ids of groups.values()) {
    if (ids.length < 2) continue
    for (const id of ids) duplicates.add(id)
  }
  return loads.filter((load) => duplicates.has(load.id)).map((load) => load.id)
}

/** Si hay al menos dos cargas del mismo flete con la misma guía sin distinguir mayúsculas. */
export const hasDuplicateFuelGuides = (
  loads: readonly Pick<FuelLoad, 'id' | 'fuelGuide'>[],
): boolean => duplicateFuelGuideLoadIdsOf(loads).length > 0

/** Campos de crédito que faltan completar en una carga (fecha y/o guía). */
export type FuelCreditField = 'fuelDate' | 'fuelGuide'

/** Lista los campos de crédito sin completar, en el orden de la pantalla Créditos. */
export function missingFuelCreditFieldsOf(
  load: Pick<FuelLoad, 'fuelDate' | 'fuelGuide'>,
): FuelCreditField[] {
  const missing: FuelCreditField[] = []
  if ((load.fuelDate ?? '').trim() === '') missing.push('fuelDate')
  if ((load.fuelGuide ?? '').trim() === '') missing.push('fuelGuide')
  return missing
}

/** Texto visible de la fecha de carga: la fecha o «Falta completar» en históricos. */
export const creditFuelDateTextOf = (value: string): string => {
  const date = (value ?? '').trim()
  return date === '' ? missingFuelCreditFieldLabel : date
}

/** Texto visible de la guía de carga: la guía recortada o «Falta completar» en históricos. */
export const creditFuelGuideTextOf = (value: string): string => {
  const guide = (value ?? '').trim()
  return guide === '' ? missingFuelCreditFieldLabel : guide
}

/**
 * Lo que el chofer escribió en el campo «Litros» del editor, ya clasificado.
 *
 * Vacío es válido y significa «todavía no lo anoto»; un número finito no negativo es válido y
 * conserva todos sus decimales; el texto que no se entiende y los negativos se rechazan en vez
 * de convertirse en `null` o en un número negativo.
 */
export type FuelLitersReading =
  | { status: 'empty' }
  | { status: 'valid'; liters: number }
  | { status: 'invalid' }
  | { status: 'negative' }

/** Lee los litros del editor con la regla es-CL de `parseDecimal`, exigiendo no negativos. */
export function readLitersInput(value: string): FuelLitersReading {
  const typed = value.trim()
  if (typed === '') return { status: 'empty' }

  const liters = parseDecimal(typed)
  if (liters === null || !Number.isFinite(liters)) return { status: 'invalid' }
  if (liters < 0 || Object.is(liters, -0)) return { status: 'negative' }

  return { status: 'valid', liters }
}
