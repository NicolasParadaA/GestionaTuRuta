import { Outlet } from 'react-router'
import { BottomNav } from './BottomNav'

/**
 * Armazón de la aplicación: barra superior, contenedor de la pantalla activa y barra de
 * navegación inferior.
 * Es el shell de `design/trucker-notebook/06-material-mobile.html` (la barra superior y la
 * barra inferior se repiten en todas las pantallas del artboard).
 *
 * La barra inferior es fija, así que se sale del flujo de la página y no reserva su altura:
 * la reserva se paga con relleno inferior. `<main>` lleva `pb-md-12` (48 px) y este contenedor
 * otro `md-12` con el área segura del teléfono sumada, de modo que el contenido termina
 * 96 px + área segura sobre el borde inferior y la barra (88 px + área segura) nunca tapa la
 * última fila de una lista. Ninguna de las dos medidas (96 y 88) existe como token: se componen
 * con el mayor de la escala, `md-12`.
 */
export function RootLayout() {
  return (
    <div
      className="mx-auto flex min-h-dvh w-full max-w-sm flex-col bg-surface text-on-surface md:max-w-xl"
      // `env()` no tiene token de diseño; la base del relleno sí: un `md-12` completo.
      style={{ paddingBottom: 'calc(var(--md-space-12) + env(safe-area-inset-bottom, 0px))' }}
    >
      <a
        href="#contenido"
        className="sr-only focus:not-sr-only focus:block focus:bg-primary focus:p-md-3 focus:text-label-large focus:text-on-primary"
      >
        Saltar al contenido
      </a>

      <header className="flex min-h-16 items-center gap-md-3 border-b border-outline-variant px-md-4">
        <div className="grid min-w-0">
          <p className="text-title-large">Mi cuaderno de ruta</p>
          <span className="text-body-small text-on-surface-variant">
            Anota lo que sabes. Completa el resto en ruta.
          </span>
        </div>
      </header>

      <main id="contenido" tabIndex={-1} className="flex-1 px-md-4 pt-md-4 pb-md-12">
        <Outlet />
      </main>

      <BottomNav />
    </div>
  )
}
