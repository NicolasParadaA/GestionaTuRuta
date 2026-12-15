import { Outlet } from 'react-router'
import { BottomNav } from './BottomNav'
import { NavRail } from './NavRail'

/**
 * Armazón de la aplicación: barra superior, contenedor de la pantalla activa y navegación.
 * En móvil es el shell de `design/trucker-notebook/06-material-mobile.html` (barra superior y
 * barra inferior repetidas en todas las pantallas). En escritorio, desde `lg` (1024 px), usa el
 * shell de `design/trucker-notebook/07-material-desktop.html`: rail lateral de 96 px, top app bar
 * de 64 px y contenido centrado con más aire.
 *
 * La barra inferior es fija, así que se sale del flujo de la página y no reserva su altura:
 * la reserva se paga con relleno inferior. `<main>` lleva `pb-md-12` (48 px) y este contenedor
 * otro `md-12` con el área segura del teléfono sumada, de modo que el contenido termina
 * 96 px + área segura sobre el borde inferior y la barra (88 px + área segura) nunca tapa la
 * última fila de una lista. Ninguna de las dos medidas (96 y 88) existe como token: se componen
 * con el mayor de la escala, `md-12`. En escritorio no hay barra inferior ni área segura que
 * reservar: el armazón pasa a una grilla de dos columnas y el relleno inferior vuelve a cero.
 */
export function RootLayout() {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-sm flex-col bg-surface pb-[calc(var(--md-space-12)_+_env(safe-area-inset-bottom,0px))] text-on-surface md:max-w-xl lg:mx-0 lg:grid lg:max-w-none lg:grid-cols-[96px_minmax(0,1fr)] lg:items-start lg:pb-0">
      <a
        href="#contenido"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:block focus:bg-primary focus:p-md-3 focus:text-label-large focus:text-on-primary"
      >
        Saltar al contenido
      </a>

      <NavRail />

      <div className="flex min-w-0 flex-1 flex-col lg:col-start-2">

        <header className="flex min-h-16 items-center gap-md-3 border-b border-outline-variant px-md-4 lg:h-16 lg:justify-between lg:gap-md-6 lg:px-8">
          <div className="grid min-w-0 lg:flex lg:w-full lg:min-w-0 lg:items-center lg:justify-between lg:gap-md-6">
            <p className="text-title-large lg:shrink-0">Mi cuaderno de ruta</p>
            <span className="text-body-small text-on-surface-variant lg:min-w-0 lg:text-right lg:text-body-medium">
              Anota lo que sabes. Completa el resto en ruta.
            </span>
          </div>
        </header>

        <main
          id="contenido"
          tabIndex={-1}
          className="flex-1 px-md-4 pt-md-4 pb-md-12 lg:mx-auto lg:w-full lg:max-w-[1120px] lg:px-8 lg:pt-10 lg:pb-14"
        >
          <Outlet />
        </main>
      </div>

      <BottomNav />
    </div>
  )
}
