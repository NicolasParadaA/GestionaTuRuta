import { Outlet } from 'react-router'

/**
 * Armazón de la aplicación: barra superior y contenedor de la pantalla activa.
 * Es el shell de `design/trucker-notebook/06-material-mobile.html` (la barra superior
 * se repite en todas las pantallas del artboard).
 */
export function RootLayout() {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[390px] flex-col bg-surface text-on-surface">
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

      <main id="contenido" tabIndex={-1} className="flex-1 px-md-4 pt-md-4 pb-md-8">
        <Outlet />
      </main>
    </div>
  )
}
