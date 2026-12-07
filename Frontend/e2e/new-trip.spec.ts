import { expect, test } from '@playwright/test'

/**
 * P1a: el inicio lleva a la pantalla «Nuevo flete», y esa pantalla muestra sus nueve campos.
 *
 * El título y los rótulos son copia literal de la pantalla «Nuevo flete» del artboard
 * aprobado `design/trucker-notebook/06-material-mobile.html`. Cada campo se busca por su
 * nombre accesible, así que si la asociación `<label htmlFor>` se rompe, la prueba falla.
 */

/** Los nueve campos de `plan.md`, con el control nativo que debe presentarlos. */
const fields = [
  { label: 'Fecha', control: 'input:date' },
  { label: 'N.º de guía', control: 'input:text' },
  { label: 'Origen', control: 'input:text' },
  { label: 'Destino', control: 'input:text' },
  { label: 'Producto', control: 'input:text' },
  // Los kilos son texto y no `number`: el control numérico descarta la coma decimal y `2,5`
  // queda como veinticinco. El teclado numérico del teléfono lo pone `inputMode="decimal"`.
  { label: 'Kilos (kg)', control: 'input:text' },
  { label: 'Hora de salida', control: 'input:time' },
  { label: 'Hora de llegada', control: 'input:time' },
  { label: 'Observaciones', control: 'textarea:' },
] as const

test('el inicio lleva a «Nuevo flete», que muestra sus nueve campos', async ({ page }) => {
  await page.goto('/')

  await page.getByRole('main').getByRole('link', { name: 'Nuevo flete' }).click()

  await expect(page).toHaveURL('/fletes/nuevo')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Nuevo flete')

  for (const field of fields) {
    const control = page.getByLabel(field.label, { exact: true })
    await expect(control, `campo «${field.label}»`).toBeVisible()

    const kind = await control.evaluate(
      (element) => `${element.tagName.toLowerCase()}:${element.getAttribute('type') ?? ''}`,
    )
    expect(kind, `control del campo «${field.label}»`).toBe(field.control)
  }
})
