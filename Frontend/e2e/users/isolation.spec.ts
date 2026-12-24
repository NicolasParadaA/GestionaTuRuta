import { E2E_ADMIN_USER, expect, loginViaApi, test } from '../fixtures'
import { mainRows, seedTrip } from '../support'
import { seedTripsViaApi } from '../apiTrips'

/**
 * T6 (S2): el aislamiento por usuario también aplica al administrador. Cada sesión lista solo
 * sus propios fletes aunque el administrador pueda gestionar cuentas.
 */
test('el administrador no ve los fletes de otro usuario y cada uno ve solo los propios', async ({
  page,
  request,
}) => {
  const conductorTrip = seedTrip({
    id: 'flete-conductor',
    date: '2026-12-15',
    origin: 'Maipú',
    destination: 'Rancagua',
    product: 'ca-24 Asfalto',
  })
  const adminTrip = seedTrip({
    id: 'flete-admin',
    date: '2026-12-15',
    origin: 'Valparaíso',
    destination: 'Santiago',
    product: 'ca-24 Asfalto',
  })

  await seedTripsViaApi(request, [conductorTrip])
  await loginViaApi(request, E2E_ADMIN_USER)
  await seedTripsViaApi(request, [adminTrip])

  const adminTrips = (await (await request.get('/trips')).json()) as readonly {
    id: string
  }[]
  expect(adminTrips.map((trip) => trip.id)).toEqual([adminTrip.id])

  await page.goto('/fletes')
  const rows = mainRows(page)
  await expect(rows).toHaveCount(1)
  await expect(rows.first()).toContainText('Maipú → Rancagua')
  await expect(page.getByRole('main')).not.toContainText('Valparaíso → Santiago')
})
