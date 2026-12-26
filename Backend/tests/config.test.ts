import assert from 'node:assert/strict'
import test from 'node:test'
import {
  resolveHost,
  resolvePort,
  resolveReadinessTimeoutMs,
  resolveShutdownDrainMs,
} from '../src/shared/config.js'

test('resolveShutdownDrainMs usa 10000 por defecto y valida rango entero', () => {
  assert.equal(resolveShutdownDrainMs(undefined), 10000)
  assert.equal(resolveShutdownDrainMs(''), 10000)
  assert.equal(resolveShutdownDrainMs('   '), 10000)
  assert.equal(resolveShutdownDrainMs(' 250 '), 250)
  assert.equal(resolveShutdownDrainMs('0'), 0)

  for (const invalid of ['-1', '1.5', 'abc', '120001', 'Infinity']) {
    assert.throws(() => resolveShutdownDrainMs(invalid), /SHUTDOWN_DRAIN_MS/)
  }
})

test('resolveReadinessTimeoutMs usa 2000 por defecto y valida rango entero', () => {
  assert.equal(resolveReadinessTimeoutMs(undefined), 2000)
  assert.equal(resolveReadinessTimeoutMs(''), 2000)
  assert.equal(resolveReadinessTimeoutMs('  '), 2000)
  assert.equal(resolveReadinessTimeoutMs(' 25 '), 25)
  assert.equal(resolveReadinessTimeoutMs('60000'), 60000)

  for (const invalid of ['0', '-1', '1.5', 'abc', '60001', 'Infinity']) {
    assert.throws(() => resolveReadinessTimeoutMs(invalid), /READINESS_TIMEOUT_MS/)
  }
})

test('resolvePort y resolveHost conservan su comportamiento', () => {
  assert.equal(resolvePort(undefined), 3000)
  assert.equal(resolvePort(' 4000 '), 4000)
  assert.equal(resolveHost(undefined), '127.0.0.1')
  assert.equal(resolveHost(' 0.0.0.0 '), '0.0.0.0')
  assert.throws(() => resolvePort('0'), /PORT/)
})
