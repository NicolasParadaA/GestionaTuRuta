import { client } from '../shared/db.js'

try {
  const rows = await client`select 1 as ok`
  const row = rows[0]
  if (row?.ok !== 1) {
    throw new Error('Unexpected response from database')
  }
  console.info('[db] connection OK (select 1)')
} catch (error) {
  console.error('[db] connection failed:', error instanceof Error ? error.message : error)
  process.exitCode = 1
} finally {
  await client.end({ timeout: 5 })
}
