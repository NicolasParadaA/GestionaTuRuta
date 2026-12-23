/**
 * Aviso único de sesión vencida.
 *
 * La capa HTTP no conoce el router ni la caché de consultas: cuando una API protegida responde
 * 401 llama a `notifyUnauthorized()` y `App` registra la acción que limpia la sesión y lleva a
 * `/login` con el aviso de sesión vencida. Las respuestas 401 de `/auth/*` no disparan este aviso.
 *
 * Cada solicitud protegida recuerda la época de sesión en la que empezó. Un 401 solo expira la
 * sesión si sigue siendo la época actual: un inicio de sesión, un cierre de sesión o un 401 ya
 * atendido avanzan la época para ignorar respuestas viejas o duplicadas en vuelo.
 */
export type UnauthorizedHandler = () => void

let unauthorizedHandler: UnauthorizedHandler | null = null
let sessionEpoch = 0

/** Época actual de la sesión; se captura al iniciar una solicitud protegida. */
export function currentSessionEpoch(): number {
  return sessionEpoch
}

/** Avanza la época para invalidar 401 en vuelo de una sesión anterior. */
export function advanceSessionEpoch(): void {
  sessionEpoch += 1
}

/** Registra (o limpia con `null`) el manejador de sesión vencida. */
export function setUnauthorizedHandler(handler: UnauthorizedHandler | null): void {
  unauthorizedHandler = handler
}

/**
 * Notifica que una API protegida rechazó la sesión actual. Ignora el aviso si la solicitud
 * empezó en una época anterior; al aceptarlo avanza la época para descartar duplicados en vuelo.
 */
export function notifyUnauthorized(requestEpoch: number = sessionEpoch): void {
  if (requestEpoch !== sessionEpoch) return
  sessionEpoch += 1
  unauthorizedHandler?.()
}
