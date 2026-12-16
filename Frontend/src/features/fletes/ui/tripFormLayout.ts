import { useSyncExternalStore } from 'react'
import type { Advance } from '../domain/advance'
import type { Expense } from '../domain/expense'
import type { FuelLoad } from '../domain/fuelLoad'
import { hasAdvancesContent, hasExpensesContent, hasFuelContent } from '../domain/tripMetrics'

/** El mismo corte que `lg` de Tailwind: escritorio desde 1024 px. */
const desktopMediaQuery = '(min-width: 1024px)'

const subscribeToDesktop = (onChange: () => void): (() => void) => {
  const media = window.matchMedia(desktopMediaQuery)
  media.addEventListener('change', onChange)
  return () => media.removeEventListener('change', onChange)
}

const desktopSnapshot = (): boolean => window.matchMedia(desktopMediaQuery).matches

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

/** Las filas del acordeón colapsado «Por completar cuando puedas». */
export const tripFormCollapsedRows = [
  {
    key: 'fuel',
    title: 'Combustible y odómetro',
    subtitle: 'Sin cargas anotadas',
    action: '+ Carga',
    icon: 'pi-truck',
  },
  {
    key: 'expenses',
    title: 'Gastos del flete',
    subtitle: 'Peajes, pensión, otros',
    action: '+ Gasto',
    icon: 'pi-receipt',
  },
  {
    key: 'advances',
    title: 'Abonos',
    subtitle: 'Plata recibida de la empresa',
    action: '+ Abono',
    icon: 'pi-wallet',
  },
] as const satisfies readonly {
  key: TripFormSectionKey
  title: string
  subtitle: string
  action: string
  icon: string
}[]
