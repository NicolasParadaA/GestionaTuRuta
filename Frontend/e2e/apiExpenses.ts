import type { APIRequestContext } from '@playwright/test'

/**
 * Siembra la lista completa de gastos a través de la API real (`PUT /expenses`, proxeado por
 * Vite). El backend valida cada gasto y persiste la lista en el orden recibido.
 */
export async function seedExpensesViaApi(
  request: APIRequestContext,
  expenses: readonly Record<string, unknown>[],
): Promise<void> {
  const response = await request.put('/expenses', {
    data: { expenses, removed: [] },
  })
  if (response.status() !== 200) {
    throw new Error(`E2E API expense seed failed with status ${response.status()}`)
  }
}
