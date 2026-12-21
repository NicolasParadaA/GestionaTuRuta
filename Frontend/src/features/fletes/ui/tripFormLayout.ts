import { useSyncExternalStore } from 'react'
import type { Advance } from '../domain/advance'
import type { Expense } from '../domain/expense'
import type { FuelLoad } from '../domain/fuelLoad'
import { hasAdvancesContent, hasExpensesContent, hasFuelContent } from '../domain/tripMetrics'

/** El mismo corte que `lg` de Tailwind: escritorio desde 1024 px. */
const desktopMediaQuery = '(min-width: 1024px)'

/**
 * La lista de medios de escritorio cuando el entorno la soporta. Se crea una sola vez y se reutiliza
 * entre suscripciones y snapshots: así todas las filas comparten la misma lista y sus listeners.
 * Sin `matchMedia` (SSR, pruebas sin navegador, navegadores viejos) o sin `addEventListener` en la
 * lista, se cae al layout móvil sin guardar un resultado que dependa del entorno.
 */
let cachedDesktopMedia: MediaQueryList | null = null

const desktopMedia = (): MediaQueryList | null => {
  if (cachedDesktopMedia !== null) return cachedDesktopMedia
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return null
  const media = window.matchMedia(desktopMediaQuery)
  if (typeof media.addEventListener !== 'function') return null
  cachedDesktopMedia = media
  return cachedDesktopMedia
}

const subscribeToDesktop = (onChange: () => void): (() => void) => {
  const media = desktopMedia()
  if (media === null) return () => {}
  media.addEventListener('change', onChange)
  return () => media.removeEventListener('change', onChange)
}

const desktopSnapshot = (): boolean => desktopMedia()?.matches ?? false

/** Si la pantalla está en el layout de escritorio del rediseño. */
export function useIsDesktop(): boolean {
  return useSyncExternalStore(subscribeToDesktop, desktopSnapshot, () => false)
}

/** Las tres secciones de registros del formulario de flete. */
export type TripFormSectionKey = 'fuel' | 'expenses' | 'advances'

export const tripFormSectionKeys: readonly TripFormSectionKey[] = [
  'fuel',
  'expenses',
  'advances',
]

export type TripFormSectionContent = Record<TripFormSectionKey, boolean>

/** Si cada sección tiene al menos un registro con contenido. */
export function tripFormSectionContentOf({
  fuelLoads,
  expenses,
  advances,
}: {
  fuelLoads: readonly FuelLoad[]
  expenses: readonly Expense[]
  advances: readonly Advance[]
}): TripFormSectionContent {
  return {
    fuel: hasFuelContent(fuelLoads),
    expenses: hasExpensesContent(expenses),
    advances: hasAdvancesContent(advances),
  }
}

/** Si alguna de las tres secciones tiene contenido. */
export const hasAnyTripRecord = (content: TripFormSectionContent): boolean =>
  tripFormSectionKeys.some((key) => content[key])

/** Si las tres secciones tienen contenido. */
export const allTripSectionsComplete = (content: TripFormSectionContent): boolean =>
  tripFormSectionKeys.every((key) => content[key])

/** Rótulo de avance de Datos del flete: «Paso 1 de 4» o «Completado». */
export const tripFormStepLabelOf = (content: TripFormSectionContent): string =>
  allTripSectionsComplete(content) ? 'Completado' : 'Paso 1 de 4'

/** Título e icono de cada sección: una sola fuente para el acordeón y las tarjetas expandidas. */
export const tripFormSectionMeta: Record<TripFormSectionKey, { title: string; icon: string }> = {
  fuel: { title: 'Combustible y odómetro', icon: 'pi-truck' },
  expenses: { title: 'Gastos del flete', icon: 'pi-receipt' },
  advances: { title: 'Abonos', icon: 'pi-wallet' },
}

/** Las filas del acordeón colapsado «Por completar cuando puedas». */
export const tripFormCollapsedRows = [
  {
    key: 'fuel',
    ...tripFormSectionMeta.fuel,
    subtitle: 'Sin cargas anotadas',
    action: '+ Carga',
  },
  {
    key: 'expenses',
    ...tripFormSectionMeta.expenses,
    subtitle: 'Peajes, Combustible, Otros',
    action: '+ Gasto',
  },
  {
    key: 'advances',
    ...tripFormSectionMeta.advances,
    subtitle: 'Plata recibida de la empresa',
    action: '+ Abono',
  },
] as const satisfies readonly {
  key: TripFormSectionKey
  title: string
  subtitle: string
  action: string
  icon: string
}[]
