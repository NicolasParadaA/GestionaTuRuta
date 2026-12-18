import type { APIRequestContext, Page } from '../fixtures'
import { seedTripsViaApi } from '../apiTrips'
import { installClock } from './clock'
import { expensesStorageKey, tripsStorageKey } from './seeds'

export type StorageSeedMode = 'always' | 'first-load' | 'per-key'

type StorageSeedOptions = {
  trips?: readonly unknown[]
  expenses?: readonly unknown[]
  clock?: boolean
  mode?: StorageSeedMode
  /** En modo `per-key`, escribe solo las claves cuyos valores fueron pasados explícitamente. */
  onlyProvidedKeys?: boolean
}

/** Siembra fletes y gastos heredados antes de que la aplicación cargue. */
export async function seedStorage(
  page: Page,
  {
    trips,
    expenses,
    clock = true,
    mode = 'per-key',
    onlyProvidedKeys = false,
  }: StorageSeedOptions = {},
): Promise<void> {
  if (clock) await installClock(page)
  const seededTrips = trips ?? []
  const seededExpenses = expenses ?? []
  const writeTrips = !onlyProvidedKeys || trips !== undefined
  const writeExpenses = !onlyProvidedKeys || expenses !== undefined
  await page.addInitScript(
    ({
      tripsKey,
      expensesKey,
      seededTrips: tripsPayload,
      seededExpenses: expensesPayload,
      seedMode,
      seedTrips,
      seedExpenses,
    }: {
      tripsKey: string
      expensesKey: string
      seededTrips: readonly unknown[]
      seededExpenses: readonly unknown[]
      seedMode: StorageSeedMode
      seedTrips: boolean
      seedExpenses: boolean
    }) => {
      if (seedMode === 'always') {
        if (seedTrips) window.localStorage.setItem(tripsKey, JSON.stringify(tripsPayload))
        if (seedExpenses) {
          window.localStorage.setItem(expensesKey, JSON.stringify(expensesPayload))
        }
        return
      }
      if (seedMode === 'first-load') {
        // Solo sembrar la primera carga: recargar o navegar después debe leer lo que la app guardó.
        if (
          window.localStorage.getItem(tripsKey) !== null ||
          window.localStorage.getItem(expensesKey) !== null
        ) {
          return
        }
        if (seedTrips) window.localStorage.setItem(tripsKey, JSON.stringify(tripsPayload))
        if (seedExpenses) {
          window.localStorage.setItem(expensesKey, JSON.stringify(expensesPayload))
        }
        return
      }
      if (seedTrips && window.localStorage.getItem(tripsKey) === null) {
        window.localStorage.setItem(tripsKey, JSON.stringify(tripsPayload))
      }
      if (seedExpenses && window.localStorage.getItem(expensesKey) === null) {
        window.localStorage.setItem(expensesKey, JSON.stringify(expensesPayload))
      }
    },
    {
      tripsKey: tripsStorageKey,
      expensesKey: expensesStorageKey,
      seededTrips,
      seededExpenses,
      seedMode: mode,
      seedTrips: writeTrips,
      seedExpenses: writeExpenses,
    },
  )
}

/**
 * Siembra fletes por la API y gastos heredados en `localStorage` antes de cargar la pantalla.
 * Se usa mientras «Mis gastos» y el editor todavía leen gastos del navegador.
 */
export async function seedApiTripsWithLocalExpenses(
  page: Page,
  request: APIRequestContext,
  trips: readonly Record<string, unknown>[],
  expenses: readonly unknown[] = [],
  { clock = true }: { clock?: boolean } = {},
): Promise<void> {
  await seedTripsViaApi(request, trips)
  if (clock) await installClock(page)
  await page.addInitScript(
    ({
      expensesKey,
      seededExpenses,
    }: {
      expensesKey: string
      seededExpenses: readonly unknown[]
    }) => {
      window.localStorage.setItem(expensesKey, JSON.stringify(seededExpenses))
    },
    { expensesKey: expensesStorageKey, seededExpenses: expenses },
  )
}

/** Precarga fletes heredados en el almacén local que el editor todavía usa. */
export async function seedLegacyTrips(
  page: Page,
  trips: readonly unknown[],
): Promise<void> {
  await page.addInitScript(
    ({ storageKey, storedTrips }) => {
      if (window.localStorage.getItem(storageKey) === null) {
        window.localStorage.setItem(storageKey, JSON.stringify(storedTrips))
      }
    },
    { storageKey: tripsStorageKey, storedTrips: trips },
  )
}

/** Precarga un único flete heredado en el almacén local. */
export async function seedLegacyTrip(
  page: Page,
  trip: Record<string, unknown>,
): Promise<void> {
  await seedLegacyTrips(page, [trip])
}

/** Escribe claves arbitrarias en `localStorage` con la app ya cargada. */
export async function writeLocalStorage(
  page: Page,
  entries: Record<string, string>,
): Promise<void> {
  await page.evaluate((values) => {
    for (const [key, value] of Object.entries(values)) {
      window.localStorage.setItem(key, value)
    }
  }, entries)
}

/** Siembra fletes heredados después de cargar `/`, para probar la migración al navegar. */
export async function seedLegacyTripsAfterLoad(
  page: Page,
  trips: readonly unknown[],
  { clock = true }: { clock?: boolean } = {},
): Promise<void> {
  if (clock) await installClock(page)
  await page.goto('/')
  await writeLocalStorage(page, { [tripsStorageKey]: JSON.stringify(trips) })
}
