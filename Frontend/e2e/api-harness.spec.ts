import { expect, test } from './fixtures'

test('la app E2E consulta la API en una base aislada vacía', async ({ request }) => {
  const response = await request.get('/trips')

  expect(response.status()).toBe(200)
  expect(await response.json()).toEqual([])
})
