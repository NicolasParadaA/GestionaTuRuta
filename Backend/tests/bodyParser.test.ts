import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { createApp } from '../src/app.js'
import { installTestAuthEnv, installTestSession } from './support/auth.js'
import { createTestDatabase, createTestDatabaseProxy } from './support/testDatabase.js'
import { startTestServer } from './support/testServer.js'

installTestAuthEnv()

const FIXTURE = {
  id: 'flete-body-1',
  updatedAt: '2026-03-14T10:00:00.000Z',
  date: '2026-03-14',
  deliveryDate: null,
  freightValue: null,
  guide: 'GR-4821',
  origin: 'Rosario',
  destination: 'Cordoba',
  product: 'Soja',
  weight: 1250.5,
  startOdometer: 104200.25,
  endOdometer: 104518.75,
  finished: false,
  fuelLoads: [],
  advances: [],
  departure: '08:15',
  arrival: '13:40',
  notes: 'Descarga en playa 3',
}

async function setupApi(t: TestContext): Promise<string> {
  const testDatabase = await createTestDatabase('test_body_parser')
  const server = await startTestServer(createApp(testDatabase.database))
  await installTestSession(t, server.baseUrl)

  t.after(async () => {
    await server.close()
    await testDatabase.drop()
  })

  return server.baseUrl
}

async function captureConsoleError<T>(
  action: (calls: unknown[][]) => Promise<T>,
): Promise<T> {
  const original = console.error
  const calls: unknown[][] = []
  console.error = (...args: unknown[]) => {
    calls.push(args)
  }
  try {
    return await action(calls)
  } finally {
    console.error = original
  }
}

test('rechaza un JSON mayor a 100kb con 413 sin mutar datos ni registrar error no manejado', async (t) => {
  const baseUrl = await setupApi(t)

  const created = await fetch(`${baseUrl}/trips`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(FIXTURE),
  })
  assert.equal(created.status, 201)

  await captureConsoleError(async (calls) => {
    const oversizedPost = await fetch(`${baseUrl}/trips`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...FIXTURE, id: 'flete-enorme', notes: 'a'.repeat(110 * 1024) }),
    })
    assert.equal(oversizedPost.status, 413)
    assert.deepStrictEqual(await oversizedPost.json(), {
      error: { message: 'Payload Too Large' },
    })

    const oversizedPut = await fetch(`${baseUrl}/trips/${FIXTURE.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...FIXTURE, notes: 'b'.repeat(110 * 1024) }),
    })
    assert.equal(oversizedPut.status, 413)
    assert.deepStrictEqual(await oversizedPut.json(), {
      error: { message: 'Payload Too Large' },
    })

    assert.equal(calls.length, 0)
  })

  const listed = await fetch(`${baseUrl}/trips`)
  assert.equal(listed.status, 200)
  assert.deepStrictEqual(await listed.json(), [FIXTURE])
})

test('rechaza charset y content-encoding no soportados con 415 sin mutar datos ni registrar error', async (t) => {
  const baseUrl = await setupApi(t)

  await captureConsoleError(async (calls) => {
    const badCharset = await fetch(`${baseUrl}/trips`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=latin1' },
      body: JSON.stringify(FIXTURE),
    })
    assert.equal(badCharset.status, 415)
    assert.deepStrictEqual(await badCharset.json(), {
      error: { message: 'Unsupported Media Type' },
    })

    const badEncoding = await fetch(`${baseUrl}/trips`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Encoding': 'compress',
      },
      body: JSON.stringify(FIXTURE),
    })
    assert.equal(badEncoding.status, 415)
    assert.deepStrictEqual(await badEncoding.json(), {
      error: { message: 'Unsupported Media Type' },
    })

    assert.equal(calls.length, 0)
  })

  const listed = await fetch(`${baseUrl}/trips`)
  assert.equal(listed.status, 200)
  assert.deepStrictEqual(await listed.json(), [])
})

test('mantiene malformed JSON como 400 Invalid JSON sin registrar error no manejado', async (t) => {
  const baseUrl = await setupApi(t)

  await captureConsoleError(async (calls) => {
    const malformed = await fetch(`${baseUrl}/trips`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"id": ',
    })
    assert.equal(malformed.status, 400)
    assert.deepStrictEqual(await malformed.json(), {
      error: { message: 'Invalid JSON' },
    })
    assert.equal(calls.length, 0)
  })

  const listed = await fetch(`${baseUrl}/trips`)
  assert.equal(listed.status, 200)
  assert.deepStrictEqual(await listed.json(), [])
})

test('mapea errores body-parser allowlisted a 400/413/415 y deja los desconocidos como 500', async (t) => {
  const cases = [
    {
      error: Object.assign(new Error('request aborted'), {
        type: 'request.aborted',
        status: 400,
        expose: true,
      }),
      status: 400,
      body: { error: { message: 'Bad Request' } },
    },
    {
      error: Object.assign(new Error('size invalid'), {
        type: 'request.size.invalid',
        status: 400,
        expose: true,
      }),
      status: 400,
      body: { error: { message: 'Bad Request' } },
    },
    {
      error: Object.assign(new Error('too large'), {
        type: 'entity.too.large',
        status: 413,
        expose: true,
      }),
      status: 413,
      body: { error: { message: 'Payload Too Large' } },
    },
    {
      error: Object.assign(new Error('other body-parser 4xx'), {
        type: 'stream.example',
        status: 400,
        expose: true,
      }),
      status: 400,
      body: { error: { message: 'Bad Request' } },
    },
  ]

  const testDatabase = await createTestDatabase('test_body_parser_errors')
  t.after(async () => {
    await testDatabase.drop()
  })

  for (const testCase of cases) {
    const control = { armed: false }
    const database = createTestDatabaseProxy(
      testDatabase.database,
      () => testCase.error,
      control,
    )
    const server = await startTestServer(createApp(database))
    await installTestSession(t, server.baseUrl)
    control.armed = true

    try {
      await captureConsoleError(async (calls) => {
        const response = await fetch(`${server.baseUrl}/trips`)
        assert.equal(response.status, testCase.status)
        assert.deepStrictEqual(await response.json(), testCase.body)
        assert.equal(calls.length, 0)
      })
    } finally {
      await server.close()
    }
  }

  const unknownError = Object.assign(new Error('unexpected'), {
    status: 400,
    expose: true,
  })
  const unknownControl = { armed: false }
  const unknownDatabase = createTestDatabaseProxy(
    testDatabase.database,
    () => unknownError,
    unknownControl,
  )
  const unknownServer = await startTestServer(createApp(unknownDatabase))
  await installTestSession(t, unknownServer.baseUrl)
  unknownControl.armed = true

  try {
    await captureConsoleError(async (calls) => {
      const response = await fetch(`${unknownServer.baseUrl}/trips`)
      assert.equal(response.status, 500)
      assert.deepStrictEqual(await response.json(), {
        error: { message: 'Internal Server Error' },
      })
      assert.equal(calls.length, 1)
    })
  } finally {
    await unknownServer.close()
  }
})
