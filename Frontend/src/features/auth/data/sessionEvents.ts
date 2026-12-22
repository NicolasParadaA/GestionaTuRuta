/**
 * Aviso único de sesión vencida.
 *
 * La capa HTTP no conoce el router ni la caché de consultas: cuando una API protegida responde
 * 401 llama a `notifyUnauthorized()` y `App` registra la acción que limpia la sesión y lleva a
 * `/login` con el aviso de sesión vencida. Las respuestas 401 de `/auth/*` no disparan este aviso.
 */
export type UnauthorizedHandler = () => void

let unauthorizedHandler: UnauthorizedHandler | null = null

/** Registra (o limpia con `null`) el manejador de sesión vencida. */
export function setUnauthorizedHandler(handler: UnauthorizedHandler | null): void {
  unauthorizedHandler = handler
}

/** Notifica que una API protegida rechazó la sesión actual. */
export function notifyUnauthorized(): void {
  unauthorizedHandler?.()
}
