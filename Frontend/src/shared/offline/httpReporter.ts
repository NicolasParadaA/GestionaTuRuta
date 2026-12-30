import type { ConnectionMonitor } from './connection'

/**
 * Puente mínimo entre la capa HTTP y el monitor de conexión activo.
 *
 * Vive aparte para que `shared/api/http` no cree un ciclo con el motor offline:
 * el núcleo de la app registra su monitor al iniciarse y las pruebas pueden
 * inyectar uno propio sin tocar variables globales del navegador.
 */
export type ConnectionReporter = Pick<
  ConnectionMonitor,
  'reportResponse' | 'reportFailure' | 'reportSuccess'
>

let activeReporter: ConnectionReporter | null = null

export function setActiveConnectionMonitor(
  monitor: ConnectionReporter | null,
): void {
  activeReporter = monitor
}

export function getActiveConnectionMonitor(): ConnectionReporter | null {
  return activeReporter
}

export function reportHttpResponse(response: { status: number }): void {
  activeReporter?.reportResponse(response)
}

export function reportHttpSuccess(): void {
  activeReporter?.reportSuccess()
}

export function reportHttpFailure(error: unknown): void {
  activeReporter?.reportFailure(error)
}
