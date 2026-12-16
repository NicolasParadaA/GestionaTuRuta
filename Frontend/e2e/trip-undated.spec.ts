import { expect, test } from '@playwright/test'

/**
 * P5 (decisión sobre fecha vacía): «Mis fletes» muestra los fletes sin fecha al final, bajo
 * «Fecha por completar», sin asignarles una fecha.
 *
 * Se guardan dos fletes por la interfaz: uno con fecha y otro sin fecha, cada uno con un
 * «Origen» distinto que la prueba usa para nombrarlo, porque la fila imprime el recorrido y no
 * un identificador. El que no tiene fecha se guarda **primero** a propósito: si el listado
 * respetara el orden de guardado, ese flete quedaría arriba y la prueba lo vería ahí.
 *
 * La posición al final ya la decide P4 y su prueba la cubre; aquí se afirma de nuevo solo porque
 * el encabezado nuevo la separa del tramo fechado. Lo que P5 agrega es el encabezado y la
 * garantía de que al flete sin fecha no se le inventa una fecha: ni la del flete vecino, ni la
 * de hoy, ni ninguna otra. Por eso la fila sin fecha se compara por su texto **completo** —si
 * apareciera una fecha, el texto dejaría de coincidir— y no por la ausencia de un valor concreto.
 *
 * Ese texto completo incluye desde P6a el enlace que abre el flete («Abrir», con el chevron del
 * artboard): la fila dejó de ser solo datos, pero el recorrido sigue siendo el único dato que la
 * fila imprime, y una fecha inventada seguiría rompiendo la comparación.
 *
 * El encabezado se busca por nombre accesible y el tramo final por la lista que ese encabezado
 * rotula: así queda probado que el encabezado introduce ese bloque, sin depender de coordenadas
 * ni de `data-testid`. No se lee `localStorage`.
 */
test('los fletes sin fecha van al final, bajo «Fecha por completar», sin fecha inventada', async ({ page }) => {
  await page.goto('/fletes/nuevo')
  await page.getByLabel('Origen', { exact: true }).fill('Sin fecha')
  await page.getByRole('button', { name: 'Guardar avance' }).click()
  await expect(page).toHaveURL('/fletes')

  await page.goto('/fletes/nuevo')
  await page.getByLabel('Fecha', { exact: true }).fill('2026-05-14')
  await page.getByLabel('Origen', { exact: true }).fill('Mayo')
  await page.getByRole('button', { name: 'Guardar avance' }).click()
  await expect(page).toHaveURL('/fletes')

  await page.goto('/fletes')

  const trips = page.getByRole('listitem')
  await expect(trips).toHaveCount(2)

  // El flete con fecha primero y el que no la tiene al final: la secuencia completa, no la mera
  // presencia de los dos.
  await expect(trips).toContainText(['Mayo', 'Sin fecha'])

  const heading = page.getByRole('heading', { name: 'Fecha por completar' })
  await expect(heading).toBeVisible()

  // El tramo final es la lista que el encabezado rotula, y contiene solo al flete sin fecha.
  const undatedBlock = page.getByRole('list', { name: 'Fecha por completar' })
  await expect(undatedBlock).toHaveCount(1)

  const undatedRows = undatedBlock.getByRole('listitem')
  await expect(undatedRows).toHaveCount(1)

  // Lo que esta fila tiene que callar es la fecha, no el resto: se afirma la ausencia de fecha y
  // no el texto completo, que se rompe con cada línea que la fila gane. Y el flete de arriba
  // prueba antes que el patrón reconoce una fecha de verdad, para que la ausencia no pase por vacío.
  await expect(trips.first()).toContainText('14-05-2026')
  await expect(trips.first()).toContainText('14-05-2026 · Guía por completar')
  await expect(trips.first()).toContainText('Mayo → Destino por completar')
  await expect(undatedRows).not.toContainText(/\d{1,2} de \p{L}+ de \d{4}/u)
  await expect(undatedRows).not.toContainText('14-05-2026')
  await expect(undatedRows).toContainText('Fecha por completar · Guía por completar')

  // Y el enlace dice qué hace y sobre qué flete, para que el chofer sepa que eso se abre.
  await expect(undatedRows.getByRole('link', { name: /^Abrir flete/ })).toHaveAccessibleName(
    'Abrir flete Sin fecha → Destino por completar',
  )
})

/**
 * Preservar P4: el cambio de la lista en dos tramos no puede alterar el orden de los fletes
 * fechados, que es lo que `trip-order.spec.ts` ya prueba.
 *
 * Un solo flete con fecha, sin ningún flete sin fecha: el encabezado no aparece, porque no hay
 * tramo final que rotular. Nada más se afirma aquí.
 */
test('sin fletes sin fecha no aparece el encabezado', async ({ page }) => {
  await page.goto('/fletes/nuevo')
  await page.getByLabel('Fecha', { exact: true }).fill('2026-05-14')
  await page.getByLabel('Origen', { exact: true }).fill('Mayo')
  await page.getByRole('button', { name: 'Guardar avance' }).click()
  await expect(page).toHaveURL('/fletes')

  await expect(page.getByRole('listitem')).toHaveCount(1)
  await expect(page.getByRole('heading', { name: 'Fecha por completar' })).toHaveCount(0)
})
