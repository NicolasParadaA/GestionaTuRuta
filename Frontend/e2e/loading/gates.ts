/** Una compuerta que mantiene una respuesta de la API en vuelo hasta que la prueba la libera. */
export function deferredGate(): { promise: Promise<void>; release: () => void } {
  let release = () => {}
  const promise = new Promise<void>((resolve) => {
    release = resolve
  })
  return { promise, release }
}
