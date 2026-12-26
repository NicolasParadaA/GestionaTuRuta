import { strictEqual } from 'node:assert'
import { test } from 'node:test'
import {
  effectiveDateOf,
  formatSavedTime,
  isInMonth,
  normalizeDate,
} from '../../src/shared/lib/date'

test('normalizeDate acepta fechas ISO y legadas y las deja en YYYY-MM-DD', () => {
  strictEqual(normalizeDate('2026-05-14'), '2026-05-14')
  strictEqual(normalizeDate('14-05-2026'), '2026-05-14')
  strictEqual(normalizeDate(' 2026-05-14 '), '2026-05-14')
  strictEqual(normalizeDate('29-02-2024'), '2024-02-29')
})

test('normalizeDate devuelve vacío para fechas vacías o inválidas', () => {
  strictEqual(normalizeDate(''), '')
  strictEqual(normalizeDate('   '), '')
  strictEqual(normalizeDate('2026-02-30'), '')
  strictEqual(normalizeDate('29-02-2025'), '')
  strictEqual(normalizeDate('31-04-2026'), '')
  strictEqual(normalizeDate('2026-13-01'), '')
  strictEqual(normalizeDate('14/05/2026'), '')
  strictEqual(normalizeDate('abc'), '')
})

test('formatSavedTime devuelve vacío para un instante vacío o ilegible', () => {
  const now = new Date(2026, 5, 14, 15, 0, 0)
  strictEqual(formatSavedTime('', now), '')
  strictEqual(formatSavedTime('   ', now), '')
  strictEqual(formatSavedTime('no-es-fecha', now), '')
  strictEqual(formatSavedTime('2026-05-14T08:05:00.000Z', new Date('invalid')), '')
})

test('formatSavedTime muestra Hoy, Ayer o la fecha corta en hora local', () => {
  const now = new Date(2026, 5, 14, 15, 0, 0)
  const today = new Date(2026, 5, 14, 8, 5, 0)
  const yesterday = new Date(2026, 5, 13, 22, 30, 0)
  const older = new Date(2026, 4, 1, 9, 0, 0)

  strictEqual(formatSavedTime(today.toISOString(), now), 'Hoy 08:05')
  strictEqual(formatSavedTime(yesterday.toISOString(), now), 'Ayer 22:30')
  strictEqual(formatSavedTime(older.toISOString(), now), '01-05-2026 09:00')
})

test('isInMonth compara el mes calendario local y acepta fechas legadas', () => {
  const december = new Date(2026, 11, 15, 12, 0, 0)
  strictEqual(isInMonth('2026-12-01', december), true)
  strictEqual(isInMonth('2026-12-31', december), true)
  strictEqual(isInMonth('10-12-2026', december), true)
  strictEqual(isInMonth('2026-11-30', december), false)
  strictEqual(isInMonth('2027-01-01', december), false)
  strictEqual(isInMonth('', december), false)
  strictEqual(isInMonth('no-es-fecha', december), false)
  strictEqual(isInMonth('2026-11-30', new Date(2026, 10, 30)), true)
})

test('effectiveDateOf usa la fecha primaria o la heredada, ambas normalizadas', () => {
  strictEqual(effectiveDateOf('14-05-2026', '2026-06-01'), '2026-05-14')
  strictEqual(effectiveDateOf('', '14-05-2026'), '2026-05-14')
  strictEqual(effectiveDateOf('invalida', '2026-06-01'), '2026-06-01')
  strictEqual(effectiveDateOf('', ''), '')
})
