import type { Page } from '../fixtures'

/** Quince de diciembre de 2026 al mediodía local, fijo antes de navegar en todas las pruebas. */
export const fixedNow = new Date(2026, 11, 15, 12, 0, 0)

/** Instala el reloj de Playwright antes de cargar la aplicación. */
export async function installClock(page: Page, time: Date = fixedNow): Promise<void> {
  await page.clock.install({ time })
}

/** «Diciembre» para el mes local fijado. */
export const currentMonthName = (() => {
  const month = new Intl.DateTimeFormat('es-CL', { month: 'long' }).format(fixedNow)
  return month.charAt(0).toUpperCase() + month.slice(1)
})()

/** «diciembre» para textos que van en medio de una frase. */
export const currentMonthLower = new Intl.DateTimeFormat('es-CL', { month: 'long' }).format(fixedNow)

export const currentYear = fixedNow.getFullYear()
export const currentPeriod = `${currentMonthName} ${currentYear}`
export const currentPeriodLower = `${currentMonthLower} de ${currentYear}`
export const currentMonthDate = `${currentYear}-${String(fixedNow.getMonth() + 1).padStart(2, '0')}-15`

/** Instante ISO de hoy a una hora local, para que la marca de guardado sea «Hoy HH:mm». */
export function todayAt(hours: number, minutes: number): string {
  return new Date(
    fixedNow.getFullYear(),
    fixedNow.getMonth(),
    fixedNow.getDate(),
    hours,
    minutes,
  ).toISOString()
}

/** Instante ISO de ayer a una hora local, para que la marca de guardado sea «Ayer HH:mm». */
export function yesterdayAt(hours: number, minutes: number): string {
  return new Date(
    fixedNow.getFullYear(),
    fixedNow.getMonth(),
    fixedNow.getDate() - 1,
    hours,
    minutes,
  ).toISOString()
}
