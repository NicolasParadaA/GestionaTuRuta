import { expect, test, type Page } from './fixtures'
import { trashTripViaApi } from './apiTrips'
import {
  boxOf,
  expectMinTouchTarget,
  mainRows,
  openTripCard,
  seedApiTripsWithExpenses,
  seedExpense,
  seedTrip,
} from './support'

const TRASH_RETENTION_TEXT =
  'Los fletes eliminados se guardan 30 días y después se borran definitivamente.'

async function openTrashFromList(page: Page): Promise<void> {
  await page
    .getByRole('main')
    .getByRole('link', { name: 'Papelera', exact: true })
    .click()
  await expect(page).toHaveURL('/fletes/papelera')
}

function tripWithInternalData(overrides: Record<string, unknown> = {}) {
  return seedTrip({
    id: 'flete-papelera',
    date: '2026-12-14',
    origin: 'Maipú',
    destination: 'Rancagua',
    product: 'Asfalto',
    fuelLoads: [
      { id: 'carga-papelera', odometer: 1000, liters: 20, amount: 48000 },
      {
        id: 'carga-papelera-credito',
        odometer: 1200,
        liters: 15,
        amount: 20000,
        paymentMethod: 'shell',
      },
    ],
    advances: [
      {
        id: 'abono-papelera',
        date: '2026-12-14',
        concept: 'Peaje',
        amount: 45000,
        category: 'toll',
      },
    ],
    ...overrides,
  })
}

const tripExpense = seedExpense({
  id: 'gasto-papelera',
  tripId: 'flete-papelera',
  date: '2026-12-14',
  concept: 'Peaje',
  amount: 1500,
  category: 'toll',
})

test('eliminar un flete pide confirmación y cancelar conserva el flete y sus gastos', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await seedApiTripsWithExpenses(
    page,
    request,
    [tripWithInternalData()],
    [tripExpense],
  )
  await page.goto('/fletes')

  const row = mainRows(page).filter({ hasText: 'Maipú → Rancagua' })
  await openTripCard(row)
  await row.getByRole('button', { name: 'Eliminar', exact: true }).click()

  const dialog = page.getByRole('dialog', { name: '¿Eliminar este flete?' })
  await expect(dialog).toBeVisible()
  await expect(dialog).toContainText('Papelera')
  await expect(dialog).toContainText('30 días')
  await dialog.getByRole('button', { name: 'Cancelar', exact: true }).click()
  await expect(dialog).toBeHidden()

  await expect(mainRows(page).filter({ hasText: 'Maipú → Rancagua' })).toHaveCount(1)

  await page.getByRole('navigation', { name: 'Navegación principal' }).getByRole('link', {
    name: 'Ver mis gastos',
  }).click()
  await expect(page).toHaveURL('/gastos')
  await expect(mainRows(page).filter({ hasText: 'Peaje' })).toHaveCount(1)
})

test('confirmar la eliminación quita el flete de Mis fletes y su gasto de Mis gastos sin recargar', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await seedApiTripsWithExpenses(
    page,
    request,
    [tripWithInternalData()],
    [tripExpense],
  )
  await page.goto('/fletes')

  const row = mainRows(page).filter({ hasText: 'Maipú → Rancagua' })
  await openTripCard(row)
  await row.getByRole('button', { name: 'Eliminar', exact: true }).click()

  const dialog = page.getByRole('dialog', { name: '¿Eliminar este flete?' })
  await dialog.getByRole('button', { name: 'Sí, eliminar flete', exact: true }).click()
  await expect(dialog).toBeHidden()

  await expect(mainRows(page)).toHaveCount(0)
  await expect(page.getByText('No hay fletes registrados', { exact: true })).toBeVisible()

  await page.getByRole('navigation', { name: 'Navegación principal' }).getByRole('link', {
    name: 'Ver mis gastos',
  }).click()
  await expect(page).toHaveURL('/gastos')
  await expect(page.getByText('Peaje', { exact: true })).toHaveCount(0)
})

test('la papelera muestra el flete eliminado con su tiempo y su resumen interno de datos', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await seedApiTripsWithExpenses(
    page,
    request,
    [tripWithInternalData()],
    [tripExpense],
  )
  await trashTripViaApi(request, 'flete-papelera')

  await page.goto('/fletes/papelera')

  await expect(page.getByRole('heading', { level: 1, name: 'Papelera' })).toBeVisible()
  await expect(page.getByText(TRASH_RETENTION_TEXT, { exact: true })).toBeVisible()

  const card = mainRows(page).filter({ hasText: 'Maipú → Rancagua' })
  await expect(card).toHaveCount(1)
  await expect(card).toContainText('Eliminado')
  await expect(card).toContainText('Gastos')
  await expect(card).toContainText('$1.500')
  await expect(card).toContainText('1 gasto')
  await expect(card).toContainText('Combustible')
  await expect(card).toContainText('$48.000')
  await expect(card).toContainText('1 carga')
  await expect(card).not.toContainText('$68.000')
  await expect(card).not.toContainText('2 cargas')
  await expect(card).toContainText('Abonos')
  await expect(card).toContainText('$45.000')
  await expect(card).toContainText('1 abono')

  const restore = card.getByRole('button', { name: 'Restaurar', exact: true })
  const permanent = card.getByRole('button', {
    name: 'Eliminar definitivamente',
    exact: true,
  })
  await expectMinTouchTarget(restore)
  await expectMinTouchTarget(permanent)
})

test('restaurar un flete desde la papelera lo devuelve a Mis fletes y a Mis gastos', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await seedApiTripsWithExpenses(
    page,
    request,
    [tripWithInternalData()],
    [tripExpense],
  )
  await trashTripViaApi(request, 'flete-papelera')

  await page.goto('/fletes')
  await openTrashFromList(page)

  const card = mainRows(page).filter({ hasText: 'Maipú → Rancagua' })
  await card.getByRole('button', { name: 'Restaurar', exact: true }).click()
  await expect(card).toHaveCount(0)
  await expect(page.getByText('La papelera está vacía', { exact: true })).toBeVisible()

  const nav = page.getByRole('navigation', { name: 'Navegación principal' })
  await nav.getByRole('link', { name: 'Menú inicio' }).click()
  await page
    .getByRole('main')
    .getByRole('link', { name: 'Ver mis fletes', exact: true })
    .click()
  await expect(page).toHaveURL('/fletes')
  await expect(mainRows(page).filter({ hasText: 'Maipú → Rancagua' })).toHaveCount(1)

  await nav.getByRole('link', { name: 'Ver mis gastos' }).click()
  await expect(page).toHaveURL('/gastos')
  await expect(mainRows(page).filter({ hasText: 'Peaje' })).toHaveCount(1)
})

test('eliminar definitivamente pide confirmación y quita el flete de la papelera', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await seedApiTripsWithExpenses(
    page,
    request,
    [tripWithInternalData()],
    [tripExpense],
  )
  await trashTripViaApi(request, 'flete-papelera')
  await page.goto('/fletes/papelera')

  const card = mainRows(page).filter({ hasText: 'Maipú → Rancagua' })
  await card
    .getByRole('button', { name: 'Eliminar definitivamente', exact: true })
    .click()

  const dialog = page.getByRole('dialog', {
    name: '¿Eliminar definitivamente este flete?',
  })
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: 'Cancelar', exact: true }).click()
  await expect(dialog).toBeHidden()
  await expect(card).toHaveCount(1)

  await card
    .getByRole('button', { name: 'Eliminar definitivamente', exact: true })
    .click()
  const confirmDialog = page.getByRole('dialog', {
    name: '¿Eliminar definitivamente este flete?',
  })
  await confirmDialog
    .getByRole('button', { name: 'Sí, eliminar definitivamente', exact: true })
    .click()
  await expect(confirmDialog).toBeHidden()

  await expect(mainRows(page)).toHaveCount(0)
  await expect(page.getByText('La papelera está vacía', { exact: true })).toBeVisible()
})

test('en móvil el acceso a la papelera, el volver y el aviso de retención cumplen 48 px', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/fletes')

  const trashLink = page.getByRole('link', { name: 'Papelera', exact: true })
  await expect(trashLink).toBeVisible()
  await expectMinTouchTarget(trashLink)
  await trashLink.click()
  await expect(page).toHaveURL('/fletes/papelera')

  await expect(page.getByRole('heading', { level: 1, name: 'Papelera' })).toBeVisible()
  await expect(page.getByText(TRASH_RETENTION_TEXT, { exact: true })).toBeVisible()
  await expect(page.getByText('La papelera está vacía', { exact: true })).toBeVisible()

  const back = page.getByRole('button', { name: 'Volver atrás' })
  await expectMinTouchTarget(back)
  await back.click()
  await expect(page).toHaveURL('/fletes')
})

test('el enlace de escritorio Papelera está rotulado y abre la ruta perezosa', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/fletes')

  const trashLink = page.getByRole('main').getByRole('link', {
    name: 'Papelera',
    exact: true,
  })
  await expect(trashLink).toBeVisible()
  const box = await boxOf(trashLink)
  expect(box.height).toBeGreaterThanOrEqual(48)
  await trashLink.click()
  await expect(page).toHaveURL('/fletes/papelera')
  await expect(page.getByRole('heading', { level: 1, name: 'Papelera' })).toBeVisible()
})
