import { config } from 'dotenv'

/** Loads variables from the local env file when present; real environment wins. */
export function loadLocalEnv(): void {
  config({ quiet: true })
}
