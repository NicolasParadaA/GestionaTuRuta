import { expect, test } from '@playwright/test'

/**
 * Límites de los casilleros: topes de largo generosos, y nada más.
 *
 * El objetivo es que el teclado del teléfono no permita escribir un párrafo entero por accidente,
 * **sin rechazar ningún dato que un chofer escribiría de verdad**. Por eso la prueba tiene dos
 * mitades y las dos importan igual:
 *
 * 1. Una dirección larga y realista —la que se escribe cuando la descarga es en un sector
 *    industrial con número de kilómetro y de bodega— entra **completa**, sin que se pierda ni un
 *    carácter, y sigue completa después de guardar.
 * 2. Un texto absurdo se corta en el tope.
 *
 * Si alguien baja el tope a algo «razonable» como 30, la primera mitad falla; si alguien lo quita,
 * falla la segunda. Las dos juntas fijan el número.
 *
 * No se afirma nada sobre letras ni números: los campos de texto libre siguen aceptando lo que
 * sea (`ca-24 Asfalto` es un producto real y lleva guion y dígitos). Tampoco hay campos
 * obligatorios: la historia pide poder guardar con casi todo vacío.
 *
 * Se escribe con `pressSequentially` y no con `fill` porque `fill` asigna el valor directamente al
 * control y el navegador no aplica el tope; solo el tecleo real lo respeta.
 */

/** Tope del campo de texto común. */
const TEXT_LIMIT = 120
/** Tope de Observaciones, que sí admite varias líneas. */
const NOTES_LIMIT = 500

/** Una dirección realista de descarga, más larga que cualquier «Maipú» de prueba. */
const longAddress = 'Ruta 5 Norte Km 12, Bodega 3, sector industrial, San Bernardo'
/** Un párrafo que nadie escribe en un casillero de origen. */
const paragraph = 'x'.repeat(200)

test('los casilleros aceptan direcciones reales completas y cortan un párrafo entero', async ({ page }) => {
  await page.goto('/fletes/nuevo')

  const origin = page.getByLabel('Origen', { exact: true })
  const destination = page.getByLabel('Destino', { exact: true })
  const notes = page.getByLabel('Observaciones', { exact: true })

  // Mitad 1: una dirección larga pero real entra completa.
  await origin.fill(longAddress)
  await expect(origin, 'una dirección real no se recorta').toHaveValue(longAddress)

  // Mitad 2: un párrafo se corta en el tope, y se corta enseguida (no al perder el foco).
  await destination.pressSequentially(paragraph)
  await expect(destination, 'el párrafo se corta en el tope').toHaveValue(paragraph.slice(0, TEXT_LIMIT))

  // Observaciones admite más, porque ahí sí se escriben varias líneas.
  await notes.pressSequentially('y'.repeat(NOTES_LIMIT + 50))
  await expect(notes, 'Observaciones tiene su propio tope').toHaveValue('y'.repeat(NOTES_LIMIT))

  // Lo escrito sobrevive al guardado: el tope no rompe nada aguas abajo.
  await page.getByRole('button', { name: 'Guardar avance' }).click()
  await expect(page).toHaveURL('/fletes')

  const trip = page.getByRole('listitem').first()
  await expect(trip).toContainText(longAddress)

  // Las observaciones siguen guardadas: se leen al reabrir el flete.
  await trip.getByRole('link', { name: /^Abrir flete/ }).click()
  await expect(page).toHaveURL(/\/fletes\/[^/]+\/editar$/)
  await expect(page.getByLabel('Origen', { exact: true })).toHaveValue(longAddress)
  await expect(page.getByLabel('Observaciones', { exact: true })).toHaveValue(
    'y'.repeat(NOTES_LIMIT),
  )
})
