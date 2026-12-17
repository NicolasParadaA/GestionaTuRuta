/** Loads variables from the local env file when present; real environment wins. */
export function loadLocalEnv(): void {
  try {
    process.loadEnvFile()
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }
}
