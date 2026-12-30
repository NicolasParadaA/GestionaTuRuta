import { expect, test, type Page } from './fixtures'
import { mainRows, seedApiTripsWithExpenses, seedTrip } from './support'

/**
 * Historia 8 — S2/S5: al iniciar la app se eliminan del navegador las cuatro claves viejas de
 * `localStorage` y se conservan las claves ajenas. La API sigue siendo la única fuente.
 */
const legacyStorageKeys = [
  'mi-cuaderno-de-ruta.fletes.v1',
  'mi-cuaderno-de-ruta.gastos.v1',
  'mi-cuaderno-de-ruta.migracion.json',
  'mi-cuaderno-de-ruta.fletes-anidados.v1',
] as const

const unrelatedStorageKey = 'mi-cuaderno-de-ruta.ajeno'
const unrelatedValue = 'valor-ajeno'

/** Lee las claves viejas y la clave ajena después de cargar la aplicación. */
async function storageSnapshot(
  page: Page,
): Promise<{ legacy: Record<string, string | null>; unrelated: string | null }> {
  return await page.evaluate(
    ({ keys, unrelatedKey }) => {
      const legacy: Record<string, string | null> = {}
      for (const key of keys) legacy[key] = window.localStorage.getItem(key)
      return { legacy, unrelated: window.localStorage.getItem(unrelatedKey) }
    },
    { keys: legacyStorageKeys, unrelatedKey: unrelatedStorageKey },
  )
}

test('al iniciar se eliminan las claves viejas de localStorage, se conservan las ajenas y la pantalla usa la API', async ({
  page,
  request,
}) => {
  const tripId = 'flete-limpio'
  const trip = seedTrip({
    id: tripId,
    date: '2026-06-14',
    origin: 'Maipú',
    destination: 'Rancagua',
    product: 'Asfalto',
    advances: [
      {
        id: 'abono-1',
        date: '2026-06-14',
        concept: 'Abono de la API',
        amount: 100000,
        category: 'toll',
      },
    ],
  })
  await seedApiTripsWithExpenses(page, request, [trip])

  await page.addInitScript(
    ({ keys, unrelatedKey, unrelatedValue, tripId }) => {
      window.localStorage.setItem(
        keys[0],
        JSON.stringify([
          {
            id: 'flete-local-viejo',
            origin: 'Origen Viejo',
            destination: 'Destino Viejo',
          },
        ]),
      )
      window.localStorage.setItem(
        keys[1],
        JSON.stringify([{ id: 'gasto-local-viejo', concept: 'Gasto Viejo', amount: 99999 }]),
      )
      window.localStorage.setItem(keys[2], JSON.stringify({ version: 1 }))
      window.localStorage.setItem(
        keys[3],
        JSON.stringify([
          {
            id: tripId,
            advances: [
              { id: 'abono-local-viejo', concept: 'Abono Viejo', amount: 88888 },
            ],
          },
        ]),
      )
      window.localStorage.setItem(unrelatedKey, unrelatedValue)
    },
    { keys: legacyStorageKeys, unrelatedKey: unrelatedStorageKey, unrelatedValue, tripId },
  )

  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/fletes')

  const rows = mainRows(page)
  await expect(rows).toHaveCount(1)
  await expect(rows.first()).toContainText('Maipú → Rancagua')
  await expect(page.getByRole('main')).not.toContainText('Origen Viejo')
  await expect(page.getByRole('main')).not.toContainText('Gasto Viejo')
  await expect(page.getByRole('main')).not.toContainText('Abono Viejo')

  const stored = await storageSnapshot(page)
  for (const key of legacyStorageKeys) {
    expect(stored.legacy[key], `${key} se elimina al iniciar`).toBeNull()
  }
  expect(stored.unrelated, 'la clave ajena al legado se conserva').toBe(unrelatedValue)
})

test('si localStorage no está disponible al iniciar, la app monta igual y muestra los datos de la API', async ({
  page,
  request,
}) => {
  const trip = seedTrip({
    id: 'flete-sin-storage',
    date: '2026-06-15',
    origin: 'Maipú',
    destination: 'Rancagua',
    product: 'Asfalto',
  })
  await seedApiTripsWithExpenses(page, request, [trip])

  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get() {
        throw new Error('localStorage bloqueado')
      },
    })
  })

  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/fletes')

  const rows = mainRows(page)
  await expect(rows).toHaveCount(1)
  await expect(rows.first()).toContainText('Maipú → Rancagua')
})
