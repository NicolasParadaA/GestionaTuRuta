import {
  E2E_ADMIN_USER,
  expect,
  loginViaApi,
  shareSessionCookie,
  test,
} from '../fixtures'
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
  const conductorTrips = (await (await request.get('/trips')).json()) as readonly {
    id: string
  }[]
  expect(conductorTrips.map((trip) => trip.id)).toEqual([conductorTrip.id])

  await loginViaApi(request, E2E_ADMIN_USER)
  await seedTripsViaApi(request, [adminTrip])

  const adminTrips = (await (await request.get('/trips')).json()) as readonly {
    id: string
  }[]
  expect(adminTrips.map((trip) => trip.id)).toEqual([adminTrip.id])

  // La UI debe verificarse con la sesión real del administrador, no con la del usuario por defecto.
  await shareSessionCookie(request, page.context())
  await page.goto('/fletes')
  const rows = mainRows(page)
  await expect(rows).toHaveCount(1)
  await expect(rows.first()).toContainText('Valparaíso → Santiago')
  await expect(page.getByRole('main')).not.toContainText('Maipú → Rancagua')
  await expect(
    page
      .getByRole('navigation', { name: 'Navegación principal' })
      .getByRole('link', { name: 'Usuarios' }),
  ).toBeVisible()
})
