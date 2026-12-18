import { expect, type Locator } from '../fixtures'

/** Caja visible de un elemento, con fallo explícito si no se pudo medir. */
export async function boxOf(locator: Locator) {
  const box = await locator.boundingBox()
  expect(box, 'el elemento tiene una caja visible').not.toBeNull()
  if (box === null) throw new Error('sin caja visible')
  return box
}

/** Verifica el objetivo táctil mínimo de 48 px en ancho y alto. */
export async function expectMinTouchTarget(locator: Locator, minimum = 48) {
  const box = await boxOf(locator)
  expect(box.height).toBeGreaterThanOrEqual(minimum)
  expect(box.width).toBeGreaterThanOrEqual(minimum)
  return box
}
