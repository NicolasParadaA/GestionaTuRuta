import { strictEqual } from 'node:assert'
import { test } from 'node:test'
import {
  formatAggregateLiters,
  formatDecimal,
  formatEfficiency,
  formatLiters,
  formatLitersInput,
  formatMoney,
  formatWeight,
  formatWeightInput,
  parseDecimal,
} from '../../src/shared/lib/number'

test('parseDecimal lee el punto decimal con uno o más dígitos detrás', () => {
  strictEqual(parseDecimal('2.5'), 2.5)
  strictEqual(parseDecimal('.5'), 0.5)
  strictEqual(parseDecimal('12.75'), 12.75)
})

test('parseDecimal lee el punto como separador de miles en grupos de tres', () => {
  strictEqual(parseDecimal('2.500'), 2500)
  strictEqual(parseDecimal('28.000'), 28000)
  strictEqual(parseDecimal('1.234.567'), 1234567)
})

test('parseDecimal con coma: la coma es decimal y los puntos a su izquierda agrupan miles', () => {
  strictEqual(parseDecimal('2.500,5'), 2500.5)
  strictEqual(parseDecimal('2,5'), 2.5)
  strictEqual(parseDecimal(',5'), 0.5)
  strictEqual(parseDecimal('1.234.567,89'), 1234567.89)
})

test('parseDecimal acepta enteros y signo', () => {
  strictEqual(parseDecimal('28000'), 28000)
  strictEqual(parseDecimal('0'), 0)
  strictEqual(parseDecimal('-2.5'), -2.5)
  strictEqual(parseDecimal('-2.500'), -2500)
  strictEqual(parseDecimal('+3.5'), 3.5)
})

test('parseDecimal devuelve null con texto vacío o inválido', () => {
  strictEqual(parseDecimal(''), null)
  strictEqual(parseDecimal('   '), null)
  strictEqual(parseDecimal('abc'), null)
  strictEqual(parseDecimal('2,5,5'), null)
  strictEqual(parseDecimal('1.234.56'), null)
  strictEqual(parseDecimal('2.500.50'), null)
  strictEqual(parseDecimal('2.'), null)
})

test('formatDecimal escribe los números en es-CL', () => {
  strictEqual(formatDecimal(2.5), '2,5')
  strictEqual(formatDecimal(28000), '28.000')
  strictEqual(formatDecimal(2500.5), '2.500,5')
})

test('formatMoney agrupa los miles y antepone el signo antes del peso cuando es negativo', () => {
  strictEqual(formatMoney(202000), '$202.000')
  strictEqual(formatMoney(-60000), '-$60.000')
  strictEqual(formatMoney(0), '$0')
})

test('formatEfficiency escribe el rendimiento en km/L con exactamente dos decimales es-CL', () => {
  strictEqual(formatEfficiency(2.41), '2,41 km/L')
  strictEqual(formatEfficiency(2), '2,00 km/L')
  strictEqual(formatEfficiency(3), '3,00 km/L')
  strictEqual(formatEfficiency(2.426), '2,43 km/L')
  strictEqual(formatEfficiency(1234.5), '1.234,50 km/L')
})

test('formatLitersInput escribe litros con exactamente dos decimales es-CL y sin unidad', () => {
  strictEqual(formatLitersInput(325.25), '325,25')
  strictEqual(formatLitersInput(80), '80,00')
  strictEqual(formatLitersInput(0), '0,00')
  strictEqual(formatLitersInput(1234.5), '1.234,50')
  strictEqual(formatLitersInput(325.256), '325,26')
})

test('formatLiters agrega la unidad L al total con exactamente dos decimales es-CL', () => {
  strictEqual(formatLiters(325.25), '325,25 L')
  strictEqual(formatLiters(80), '80,00 L')
  strictEqual(formatLiters(0), '0,00 L')
  strictEqual(formatLiters(1234.5), '1.234,50 L')
})

test('formatAggregateLiters escribe litros agregados como entero es-CL con miles y unidad L', () => {
  strictEqual(formatAggregateLiters(325250), '325.250 L')
  strictEqual(formatAggregateLiters(135), '135 L')
  strictEqual(formatAggregateLiters(0), '0 L')
  strictEqual(formatAggregateLiters(999.4), '999 L')
  strictEqual(formatAggregateLiters(325250.8), '325.251 L')
})

test('formatWeightInput escribe el peso en toneladas con exactamente dos decimales es-CL', () => {
  strictEqual(formatWeightInput(25250), '25,25')
  strictEqual(formatWeightInput(28000), '28,00')
  strictEqual(formatWeightInput(0), '0,00')
  strictEqual(formatWeightInput(1234500), '1.234,50')
  strictEqual(formatWeightInput(28125), '28,13')
})

test('formatWeight agrega la unidad toneladas al peso convertido de kilos', () => {
  strictEqual(formatWeight(25250), '25,25 toneladas')
  strictEqual(formatWeight(28000), '28,00 toneladas')
  strictEqual(formatWeight(0), '0,00 toneladas')
  strictEqual(formatWeight(1234500), '1.234,50 toneladas')
})
