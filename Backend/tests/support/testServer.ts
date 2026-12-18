import type { Server } from 'node:http'
import type { Express } from 'express'

export interface TestServer {
  readonly baseUrl: string
  close(): Promise<void>
}

/** Starts the app on an ephemeral loopback port and exposes its base URL. */
export async function startTestServer(app: Express): Promise<TestServer> {
  const server = await new Promise<Server>((resolve) => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener))
  })

  const address = server.address()
  if (address === null || typeof address === 'string') {
    throw new Error('test server must listen on a TCP port')
  }

  return {
    baseUrl: `http://127.0.0.1:${address.port}`,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()))
      }),
  }
}
