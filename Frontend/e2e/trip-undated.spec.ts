import { expect, test } from './fixtures'
import { seedTripsViaApi } from './apiTrips'
import { seedTrip } from './support'

/**
 * P5 (decisión sobre fecha vacía): «Mis fletes» muestra los fletes sin fecha al final, bajo
 * «Fecha por completar», sin asignarles una fecha.
 *
 * Se siembran dos fletes por la API: uno con fecha y otro sin fecha, cada uno con un «Origen»
 * distinto que la prueba usa para nombrarlo. El que no tiene fecha se guarda **primero** a
 * propósito: si el listado respetara el orden de guardado, ese flete quedaría arriba y la prueba
 * lo vería ahí. Lo que P5 agrega es el encabezado y la garantía de que al flete sin fecha no se le
 * inventa una fecha; por eso la fila sin fecha se compara por la ausencia de una fecha corta
 * `DD-MM-YYYY`, no por un texto completo que cambia con cada línea visual.
 *
 * El encabezado se busca por nombre accesible y el tramo final por la lista que ese encabezado
 * rotula: así queda probado que el encabezado introduce ese bloque, sin depender de coordenadas
 * ni de `data-testid`. No se lee `localStorage`.
 */
test('los fletes sin fecha van al final, bajo «Fecha por completar», sin fecha inventada', async ({
  page,
  request,
}) => {
  await seedTripsViaApi(request, [
    seedTrip({ id: 'flete-sin-fecha', origin: 'Sin fecha' }),
    seedTrip({ id: 'flete-mayo', date: '2026-05-14', origin: 'Mayo' }),
  ])

  await page.goto('/fletes')

  const trips = page.getByRole('listitem')
  await expect(trips).toHaveCount(2)

  // El flete con fecha primero y el que no la tiene al final: la secuencia completa, no la mera
  // presencia de los dos.
  await expect(trips).toContainText(['Mayo', 'Sin fecha'])

  const heading = page.getByRole('heading', { level: 3, name: 'Fecha por completar', exact: true })
  await expect(heading).toBeVisible()

  // El tramo final es la lista que el encabezado rotula, y contiene solo al flete sin fecha.
  const undatedBlock = page.getByRole('list', { name: 'Fecha por completar' })
  await expect(undatedBlock).toHaveCount(1)

  const undatedRows = undatedBlock.getByRole('listitem')
  await expect(undatedRows).toHaveCount(1)

  // Lo que esta fila tiene que callar es la fecha, no el resto: se afirma la ausencia de una fecha
  // corta `DD-MM-YYYY` y no el texto completo, que se rompe con cada línea que la fila gane.
  await expect(trips.first()).toContainText('14-05-2026 · Guía por completar')
  await expect(trips.first()).toContainText('Mayo → Destino por completar')
  await expect(undatedRows).not.toContainText(/\d{2}-\d{2}-\d{4}/)
  await expect(undatedRows).toContainText('Fecha por completar · Guía por completar')

  // Y el enlace dice qué hace y sobre qué flete, para que el chofer sepa que eso se abre.
  await expect(undatedRows.getByRole('link', { name: /^Abrir flete/ })).toHaveAccessibleName(
    'Abrir flete Sin fecha → Destino por completar',
  )
})

/**
 * Preservar P4: el cambio de la lista en dos tramos no puede alterar el orden de los fletes
 * fechados. Un solo flete con fecha, sin ningún flete sin fecha: el encabezado no aparece.
 */
test('sin fletes sin fecha no aparece el encabezado', async ({ page, request }) => {
  await seedTripsViaApi(request, [
    seedTrip({ id: 'flete-mayo', date: '2026-05-14', origin: 'Mayo' }),
  ])

  await page.goto('/fletes')

  await expect(page.getByRole('listitem')).toHaveCount(1)
  await expect(page.getByRole('heading', { level: 3, name: 'Fecha por completar', exact: true })).toHaveCount(0)
})
