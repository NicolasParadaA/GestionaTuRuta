import { deepStrictEqual, strictEqual } from 'node:assert'
import { test } from 'node:test'
import { readWeightInput, savedWeightKilograms } from '../../src/features/fletes/domain/tripWeight'

test('readWeightInput convierte toneladas es-CL a kilos sin perder precisión', () => {
  deepStrictEqual(readWeightInput('25,25'), { status: 'valid', kilograms: 25250 })
  deepStrictEqual(readWeightInput('1.234,50'), { status: 'valid', kilograms: 1234500 })
  deepStrictEqual(readWeightInput('28'), { status: 'valid', kilograms: 28000 })
  deepStrictEqual(readWeightInput('0'), { status: 'valid', kilograms: 0 })
  deepStrictEqual(readWeightInput('0,5'), { status: 'valid', kilograms: 500 })
  deepStrictEqual(readWeightInput('1,005'), { status: 'valid', kilograms: 1005 })
  deepStrictEqual(readWeightInput('25,256'), { status: 'valid', kilograms: 25256 })
})

test('readWeightInput fija la lectura es-CL de toneladas con coma decimal y punto de miles', () => {
  deepStrictEqual(readWeightInput('25,25'), { status: 'valid', kilograms: 25250 })
  deepStrictEqual(readWeightInput('1.234,50'), { status: 'valid', kilograms: 1234500 })
  deepStrictEqual(readWeightInput('25.250'), { status: 'valid', kilograms: 25250000 })
  deepStrictEqual(readWeightInput('25.25'), { status: 'valid', kilograms: 25250 })
  deepStrictEqual(readWeightInput('25,250'), { status: 'valid', kilograms: 25250 })
  deepStrictEqual(readWeightInput('1.234'), { status: 'valid', kilograms: 1234000 })
  deepStrictEqual(readWeightInput('1,234.50'), { status: 'invalid' })
})

test('readWeightInput distingue vacío, texto inválido y negativos', () => {
  deepStrictEqual(readWeightInput(''), { status: 'empty' })
  deepStrictEqual(readWeightInput('   '), { status: 'empty' })
  deepStrictEqual(readWeightInput('abc'), { status: 'invalid' })
  deepStrictEqual(readWeightInput('2,5,5'), { status: 'invalid' })
  deepStrictEqual(readWeightInput('9'.repeat(400)), { status: 'invalid' })
  deepStrictEqual(readWeightInput('-5'), { status: 'negative' })
  deepStrictEqual(readWeightInput('-0,5'), { status: 'negative' })
})

test('savedWeightKilograms conserva los kilos crudos cuando el texto no se tocó', () => {
  strictEqual(savedWeightKilograms('28,13', { text: '28,13', kilograms: 28125 }), 28125)
  strictEqual(savedWeightKilograms('25,00', { text: '25,00', kilograms: 25000 }), 25000)
})

test('savedWeightKilograms lee las toneladas escritas cuando el texto cambió', () => {
  strictEqual(savedWeightKilograms('25,25', { text: '', kilograms: null }), 25250)
  strictEqual(savedWeightKilograms('25,25', { text: '25,00', kilograms: 25000 }), 25250)
  strictEqual(savedWeightKilograms('0', { text: '', kilograms: null }), 0)
  strictEqual(savedWeightKilograms('', { text: '25,00', kilograms: 25000 }), null)
})
