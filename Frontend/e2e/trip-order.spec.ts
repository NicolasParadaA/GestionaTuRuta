import { expect, test } from './fixtures'
import { seedTripsViaApi } from './apiTrips'
import { seedTrip } from './support'

/**
 * P4 (CA2): «Mis fletes» muestra los fletes con fecha del más reciente al más antiguo.
 *
 * La regla de orden vive en el dominio y tiene su prueba unitaria; aquí se verifica que la
 * pantalla la aplique. Se siembran tres fletes por la API con un orden de guardado que **no** es
 * el de la pantalla: marzo, junio, mayo. Si la lista respetara el orden de guardado, la prueba
 * vería Marzo, Junio, Mayo; la regla pide Junio, Mayo, Marzo. Cada flete lleva un `Origen`
 * distinto solo para poder nombrarlo en la aserción: la fila imprime el recorrido.
 *
 * Los fletes sin fecha quedan fuera de esta prueba a propósito: su posición es la de P5.
 */

/** Los tres fletes y el orden en que se siembran, que es el inverso al de la pantalla. */
const savedTrips = [
  { id: 'flete-marzo', date: '2026-03-02', origin: 'Marzo' },
  { id: 'flete-junio', date: '2026-06-01', origin: 'Junio' },
  { id: 'flete-mayo', date: '2026-05-14', origin: 'Mayo' },
] as const

test('los fletes se listan de la fecha más reciente a la más antigua', async ({
  page,
  request,
}) => {
  await seedTripsViaApi(
    request,
    savedTrips.map((trip) =>
      seedTrip({ id: trip.id, date: trip.date, origin: trip.origin }),
    ),
  )

  await page.goto('/fletes')

  const trips = page.getByRole('listitem')
  await expect(trips).toHaveCount(3)

  // La lista de textos se compara posición por posición: junio (más reciente), mayo, marzo.
  await expect(trips).toContainText([
    'Junio → Destino por completar',
    'Mayo → Destino por completar',
    'Marzo → Destino por completar',
  ])
})
