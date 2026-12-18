import type { Page } from '../fixtures'

/** Hace fallar una única escritura en `localStorage` para la clave indicada. */
export async function failNextWriteTo(page: Page, failingKey: string): Promise<void> {
  await page.addInitScript((key: string) => {
    const prototype = Object.getPrototypeOf(window.localStorage) as Storage
    const real = prototype.setItem
    prototype.setItem = function setItem(this: Storage, name: string, value: string) {
      const scope = window as { trapUsed?: boolean }
      if (!scope.trapUsed && name === key) {
        scope.trapUsed = true
        throw new Error('QuotaExceededError')
      }
      real.call(this, name, value)
    } as Storage['setItem']
  }, failingKey)
}
