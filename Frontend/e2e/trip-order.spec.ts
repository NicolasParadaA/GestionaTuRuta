import { expect, test } from '@playwright/test'

/**
 * P4 (CA2): «Mis fletes» muestra los fletes con fecha del más reciente al más antiguo.
 *
 * Se guardan tres fletes por la interfaz, en un orden de guardado que **no** es el de la
 * pantalla: marzo, junio, mayo. Si la lista respetara el orden de guardado, la prueba vería
 * Marzo, Junio, Mayo; la regla de P4 pide Junio, Mayo, Marzo. La fecha se escribe en el control
 * nativo «Fecha», así que la prueba ejercita el mismo camino que el chofer.
 *
 * Cada flete lleva un `Origen` distinto solo para poder nombrarlo en la aserción: la fila no
 * imprime un identificador, imprime el recorrido. Se afirma la secuencia completa de filas, no
 * la mera presencia de las tres, porque un listado en orden de guardado también las tendría.
 *
 * Los fletes sin fecha quedan fuera de esta prueba a propósito: su posición es la de P5, y
 * afirmar aquí dónde van obligaría a decidir dos veces lo mismo.
 */

/** Los tres fletes y el orden en que se guardan, que es el inverso al de la pantalla. */
const savedTrips = [
  { date: '2026-03-02', origin: 'Marzo' },
  { date: '2026-06-01', origin: 'Junio' },
  { date: '2026-05-14', origin: 'Mayo' },
] as const

test('los fletes se listan de la fecha más reciente a la más antigua', async ({ page }) => {
  for (const trip of savedTrips) {
    // El enlace «Nuevo flete» está en la barra de navegación de todas las pantallas; aun así se
    // vuelve al formulario por su ruta, que es la misma que el enlace abre.
    await page.goto('/fletes/nuevo')

    await page.getByLabel('Fecha', { exact: true }).fill(trip.date)
    await page.getByLabel('Origen', { exact: true }).fill(trip.origin)

    await page.getByRole('button', { name: 'Guardar avance' }).click()
    await expect(page).toHaveURL('/fletes')
  }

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
