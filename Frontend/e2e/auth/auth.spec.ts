import {
  E2E_AUTH_CREDENTIALS,
  E2E_DEFAULT_USER,
  expect,
  test,
  type Page,
} from '../fixtures'
import { deferredGate } from '../loading/gates'
import { expectMinTouchTarget } from '../support'

/**
 * S5 — Login propio de la app. Todas las pruebas de este archivo desactivan el login automático
 * de fixtures para partir sin sesión y autenticarse por la interfaz real.
 */
test.use({ autoLogin: false })

/** Saludo esperado a partir del usuario real de las credenciales E2E. */
const greeting = `Hola, ${E2E_DEFAULT_USER.name}`

const emailLabel = 'Correo'
const passwordLabel = 'Contraseña'
const submitName = 'Entrar'

/** Completa y envía el formulario de la pantalla `/login` actual, sin recargar. */
async function submitLogin(
  page: Page,
  credentials: { email: string; password: string } = E2E_AUTH_CREDENTIALS,
): Promise<void> {
  await page.getByLabel(emailLabel, { exact: true }).fill(credentials.email)
  await page.getByLabel(passwordLabel, { exact: true }).fill(credentials.password)
  await page.getByRole('button', { name: submitName, exact: true }).click()
}

/** Abre `/login`, completa credenciales válidas y espera la entrada a Inicio. */
async function loginThroughUi(page: Page): Promise<void> {
  await page.goto('/login')
  await submitLogin(page)
  await expect(page).toHaveURL('/')
  await expect(page.getByRole('heading', { level: 1, name: greeting })).toBeVisible()
}

test('mientras verifica la sesión muestra carga y un error de /auth/me permite reintentar', async ({
  page,
}) => {
  const gate = deferredGate()
  let attempts = 0
  await page.route('**/auth/me', async (route) => {
    attempts += 1
    if (attempts === 1) {
      await gate.promise
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ error: { message: 'fallo simulado' } }),
      })
      return
    }
    await route.continue()
  })

  await page.goto('/fletes')
  const loading = page.getByRole('status').filter({ hasText: 'Cargando sesión' })
  await expect(loading).toBeVisible()

  gate.release()
  const alert = page.getByRole('alert')
  await expect(
    alert.getByRole('heading', { level: 1, name: 'No pudimos verificar tu sesión' }),
  ).toBeVisible()

  // El reintento consulta /auth/me de nuevo: sin cookie la sesión no existe y va a /login.
  await alert.getByRole('button', { name: 'Reintentar', exact: true }).click()
  await expect(page).toHaveURL('/login')
  expect(attempts).toBeGreaterThanOrEqual(2)
})

test('/login muestra la carga y el error compartidos al verificar la sesión y permite reintentar', async ({
  page,
}) => {
  const gate = deferredGate()
  let attempts = 0
  await page.route('**/auth/me', async (route) => {
    attempts += 1
    if (attempts === 1) {
      await gate.promise
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ error: { message: 'fallo simulado' } }),
      })
      return
    }
    await route.continue()
  })

  await page.goto('/login')
  const loading = page.getByRole('status').filter({ hasText: 'Cargando sesión' })
  await expect(loading).toBeVisible()

  gate.release()
  const alert = page.getByRole('alert')
  await expect(
    alert.getByRole('heading', { level: 1, name: 'No pudimos verificar tu sesión' }),
  ).toBeVisible()

  await alert.getByRole('button', { name: 'Reintentar', exact: true }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Iniciar sesión' })).toBeVisible()
  expect(attempts).toBeGreaterThanOrEqual(2)
})

test('sin sesión una ruta protegida redirige a /login y tras entrar vuelve al destino original', async ({
  page,
}) => {
  await page.goto('/fletes/nuevo')

  await expect(page).toHaveURL('/login')
  await expect(page.getByRole('heading', { level: 1, name: 'Iniciar sesión' })).toBeVisible()
  await expect(page.getByLabel(emailLabel, { exact: true })).toBeVisible()
  await expect(page.getByLabel(passwordLabel, { exact: true })).toBeVisible()

  await submitLogin(page)

  await expect(page).toHaveURL('/fletes/nuevo')
  await expect(page.getByRole('heading', { level: 1, name: 'Nuevo flete' })).toBeVisible()
})

test('credenciales incorrectas muestran el error exacto y no inician sesión', async ({ page }) => {
  await page.goto('/login')
  await submitLogin(page, { email: E2E_AUTH_CREDENTIALS.email, password: 'incorrecta' })

  const alert = page.getByRole('alert')
  await expect(alert).toBeVisible()
  await expect(alert).toHaveText('Correo o contraseña incorrectos')
  await expect(page).toHaveURL('/login')
  await expect(page.getByRole('button', { name: submitName, exact: true })).toBeEnabled()

  // No quedó una sesión iniciada: una ruta protegida vuelve a pedir login.
  await page.goto('/')
  await expect(page).toHaveURL('/login')
})

test('el envío deshabilita Entrar con spinner mientras responde la API', async ({ page }) => {
  const gate = deferredGate()
  let loginPosts = 0
  let held = false
  await page.route('**/auth/login', async (route) => {
    if (route.request().method() === 'POST' && !held) {
      held = true
      loginPosts += 1
      await gate.promise
    }
    await route.continue()
  })

  await page.goto('/login')
  await submitLogin(page)

  await expect.poll(() => loginPosts).toBe(1)
  const submit = page.getByRole('button', { name: submitName, exact: true })
  await expect(submit).toBeDisabled()
  await expect(submit).toHaveAttribute('aria-busy', 'true')
  await expect(submit.locator('i.pi-spinner')).toBeVisible()

  gate.release()
  await expect(page).toHaveURL('/')
  await expect(page.getByRole('heading', { level: 1, name: greeting })).toBeVisible()
})

test('iniciar sesión persiste tras recargar y /login redirige a inicio con sesión válida', async ({
  page,
}) => {
  await loginThroughUi(page)

  await page.reload()
  await expect(page).toHaveURL('/')
  await expect(page.getByRole('heading', { level: 1, name: greeting })).toBeVisible()

  await page.goto('/login')
  await expect(page).toHaveURL('/')
  await expect(page.getByRole('heading', { level: 1, name: greeting })).toBeVisible()
  await expect(
    page.getByRole('main').getByRole('button', { name: 'Cerrar sesión' }),
  ).toBeVisible()
})

test('cerrar sesión limpia la sesión y la caché, vuelve a /login y está accesible en móvil', async ({
  page,
}) => {
  let tripsGets = 0
  page.on('request', (request) => {
    if (
      request.method() === 'GET' &&
      new URL(request.url()).pathname === '/trips'
    ) {
      tripsGets += 1
    }
  })

  await loginThroughUi(page)
  await expect.poll(() => tripsGets).toBe(1)

  const desktopLogout = page.getByRole('main').getByRole('button', { name: 'Cerrar sesión' })
  await expect(desktopLogout).toBeVisible()
  await desktopLogout.click()
  const logoutDialog = page.getByRole('dialog', { name: '¿Cerrar sesión?' })
  await expect(logoutDialog).toBeVisible()
  await logoutDialog.getByRole('button', { name: 'Sí, cerrar sesión', exact: true }).click()

  await expect(page).toHaveURL('/login')
  await expect(page.getByRole('heading', { level: 1, name: 'Iniciar sesión' })).toBeVisible()
  expect(await page.evaluate(async () => (await fetch('/trips')).status)).toBe(401)

  // Volver a entrar sin recargar debe pedir de nuevo los datos: la caché se limpió al salir.
  const tripsGetsBeforeRelogin = tripsGets
  await submitLogin(page)
  await expect(page).toHaveURL('/')
  await expect(page.getByRole('heading', { level: 1, name: greeting })).toBeVisible()
  await expect.poll(() => tripsGets).toBeGreaterThan(tripsGetsBeforeRelogin)

  await page.setViewportSize({ width: 390, height: 844 })
  const mobileLogout = page.getByRole('main').getByRole('button', { name: 'Cerrar sesión' })
  await expect(mobileLogout).toBeVisible()
  await expectMinTouchTarget(mobileLogout)
  await mobileLogout.click()
  const mobileDialog = page.getByRole('dialog', { name: '¿Cerrar sesión?' })
  await expect(mobileDialog).toBeVisible()
  await mobileDialog.getByRole('button', { name: 'Sí, cerrar sesión', exact: true }).click()
  await expect(page).toHaveURL('/login')
})

test('si falla el cierre de sesión muestra error, conserva la sesión y permite reintentar', async ({
  page,
}) => {
  await loginThroughUi(page)
  let failLogout = true
  await page.route('**/auth/logout', async (route) => {
    if (route.request().method() !== 'POST') {
      await route.continue()
      return
    }
    if (failLogout) {
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ error: { message: 'fallo simulado' } }),
      })
      return
    }
    await route.continue()
  })

  const desktopLogout = page.getByRole('main').getByRole('button', { name: 'Cerrar sesión' })
  await desktopLogout.click()
  const logoutDialog = page.getByRole('dialog', { name: '¿Cerrar sesión?' })
  const confirmLogout = logoutDialog.getByRole('button', { name: 'Sí, cerrar sesión', exact: true })
  await confirmLogout.click()
  const alert = logoutDialog.getByRole('alert')
  await expect(alert).toHaveText('No pudimos cerrar sesión. Inténtalo de nuevo.')
  await expect(page).toHaveURL('/')
  await expect(page.getByRole('heading', { level: 1, name: greeting })).toBeVisible()
  expect(await page.evaluate(async () => (await fetch('/trips')).status)).toBe(200)

  // Reintentar limpia el aviso y, ahora con éxito, vuelve a /login.
  failLogout = false
  await confirmLogout.click()
  await expect(page).toHaveURL('/login')
  await expect(page.getByRole('dialog', { name: '¿Cerrar sesión?' })).toHaveCount(0)

  // El botón compacto móvil muestra el mismo aviso sin romper su cabecera.
  await loginThroughUi(page)
  await page.setViewportSize({ width: 390, height: 844 })
  failLogout = true
  const mobileLogout = page.getByRole('main').getByRole('button', { name: 'Cerrar sesión' })
  await expect(mobileLogout).toBeVisible()
  await expectMinTouchTarget(mobileLogout)
  await mobileLogout.click()
  const mobileDialog = page.getByRole('dialog', { name: '¿Cerrar sesión?' })
  const mobileConfirm = mobileDialog.getByRole('button', { name: 'Sí, cerrar sesión', exact: true })
  await mobileConfirm.click()
  await expect(mobileDialog.getByRole('alert')).toHaveText(
    'No pudimos cerrar sesión. Inténtalo de nuevo.',
  )
  await expect(page).toHaveURL('/')
  await expect(page.getByRole('heading', { level: 1, name: greeting })).toBeVisible()

  failLogout = false
  await mobileConfirm.click()
  await expect(page).toHaveURL('/login')
})

test('un 401 de una API protegida por sesión vencida vuelve a /login con aviso y conserva el destino', async ({
  page,
}) => {
  await loginThroughUi(page)
  await expect(page.getByRole('main').getByText(/fletes? · \d+ en borrador/)).toBeVisible()

  // Simula la expiración de la cookie mientras la pantalla sigue abierta.
  await page.context().clearCookies()
  await page.getByRole('main').getByRole('link', { name: 'Nuevo flete', exact: true }).click()
  await expect(page).toHaveURL('/fletes/nuevo')
  await page.getByLabel('Origen', { exact: true }).fill('Maipú')
  await page.getByLabel('Destino', { exact: true }).fill('Rancagua')
  await page.getByRole('button', { name: 'Guardar avance' }).click()

  await expect(page).toHaveURL('/login')
  await expect(page.getByRole('status')).toContainText(
    'Tu sesión expiró. Inicia sesión nuevamente.',
  )
  await expect(page.getByRole('heading', { level: 1, name: 'Iniciar sesión' })).toBeVisible()

  await submitLogin(page)
  await expect(page).toHaveURL('/fletes/nuevo')
  await expect(page.getByRole('heading', { level: 1, name: 'Nuevo flete' })).toBeVisible()
})


test('el saludo de Inicio usa el name de la sesión', async ({ page }) => {
  await loginThroughUi(page)
  await page.route('**/auth/me', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        user: {
          id: 'session-maria',
          name: 'maria-ruta',
          email: 'maria@example.test',
          role: 'user',
          emailVerified: true,
        },
      }),
    })
  })
  await page.reload()
  await expect(page.getByRole('heading', { level: 1, name: 'Hola, maria-ruta' })).toBeVisible()
  await expect(page.locator('body')).not.toContainText('Sin patente')
})

test('el cierre de sesión solo aparece en Inicio y pide confirmación antes de cerrar', async ({
  page,
}) => {
  await loginThroughUi(page)

  for (const path of ['/fletes', '/fletes/nuevo', '/gastos', '/fletes/papelera']) {
    await page.goto(path)
    await expect(page.getByRole('button', { name: 'Cerrar sesión' })).toHaveCount(0)
  }

  await page.goto('/')
  const logout = page.getByRole('main').getByRole('button', { name: 'Cerrar sesión', exact: true })
  await expect(logout).toBeVisible()
  await logout.click()
  const dialog = page.getByRole('dialog', { name: '¿Cerrar sesión?' })
  await expect(dialog).toBeVisible()
  await expect(dialog).toContainText('Tendrás que iniciar sesión de nuevo para usar la aplicación.')
  await expect(dialog.getByRole('button', { name: 'Sí, cerrar sesión', exact: true })).toBeVisible()
  await dialog.getByRole('button', { name: 'Cancelar', exact: true }).click()
  await expect(dialog).toBeHidden()
  await expect(page).toHaveURL('/')
  expect(await page.evaluate(async () => (await fetch('/trips')).status)).toBe(200)
})
