import { deepStrictEqual, strictEqual } from 'node:assert'
import { test } from 'node:test'
import { readLitersInput } from '../../src/features/fletes/domain/fuelLoad'
import { fuelLitersOf } from '../../src/features/fletes/domain/tripMetrics'
import { sampleFuelLoad } from './fixtures'

test('readLitersInput acepta decimales es-CL no negativos y conserva el valor crudo', () => {
  deepStrictEqual(readLitersInput('325,25'), { status: 'valid', liters: 325.25 })
  deepStrictEqual(readLitersInput('1.234,50'), { status: 'valid', liters: 1234.5 })
  deepStrictEqual(readLitersInput('80'), { status: 'valid', liters: 80 })
  deepStrictEqual(readLitersInput('0'), { status: 'valid', liters: 0 })
  deepStrictEqual(readLitersInput('325,256'), { status: 'valid', liters: 325.256 })
})

test('readLitersInput distingue vacío de texto inválido y de negativos', () => {
  deepStrictEqual(readLitersInput(''), { status: 'empty' })
  deepStrictEqual(readLitersInput('   '), { status: 'empty' })
  deepStrictEqual(readLitersInput('abc'), { status: 'invalid' })
  deepStrictEqual(readLitersInput('2,5,5'), { status: 'invalid' })
  deepStrictEqual(readLitersInput('-5'), { status: 'negative' })
  deepStrictEqual(readLitersInput('-0,5'), { status: 'negative' })
})

test('fuelLitersOf suma los litros crudos sin redondear y cuenta los nulos como cero', () => {
  strictEqual(
    fuelLitersOf([
      sampleFuelLoad({ id: 'carga-1', liters: 200.5 }),
      sampleFuelLoad({ id: 'carga-2', liters: 124.75 }),
      sampleFuelLoad({ id: 'carga-3', liters: null }),
    ]),
    325.25,
  )
})
