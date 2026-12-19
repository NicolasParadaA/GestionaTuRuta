import type { APIRequestContext, Page } from '../fixtures'
import { seedExpensesViaApi } from '../apiExpenses'
import { seedTripsViaApi } from '../apiTrips'
import { installClock } from './clock'

/**
 * Siembra fletes por la API y, cuando se indican, sus gastos por la API (`PUT /expenses`) antes
 * de cargar la pantalla. Las cargas de combustible y los abonos viajan en el payload del flete; el
 * reloj se instala antes de navegar para que las fechas visibles sean deterministas.
 */
export async function seedApiTripsWithExpenses(
  page: Page,
  request: APIRequestContext,
  trips: readonly Record<string, unknown>[],
  expenses: readonly Record<string, unknown>[] = [],
  { clock = true }: { clock?: boolean } = {},
): Promise<void> {
  await seedTripsViaApi(request, trips)
  await seedExpensesViaApi(request, expenses)
  if (clock) await installClock(page)
}
