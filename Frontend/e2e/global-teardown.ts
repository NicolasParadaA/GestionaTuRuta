import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const backendDir = fileURLToPath(new URL('../../Backend', import.meta.url))

/**
 * Drops the isolated E2E schema after the suite, even when Playwright kills the
 * API process before its own shutdown handler can clean up.
 */
export default async function globalTeardown(): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const child = spawn('npm run e2e:drop', {
      cwd: backendDir,
      stdio: 'inherit',
      shell: true,
    })

    child.on('error', reject)
    child.on('exit', (code) => {
      if (code === 0) {
        resolve()
        return
      }
      reject(new Error(`e2e:drop exited with code ${code ?? 'unknown'}`))
    })
  })
}
