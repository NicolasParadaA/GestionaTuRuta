function App() {
  return (
    <div className="flex min-h-dvh flex-col bg-surface text-on-surface">
      <a
        href="#contenido"
        className="sr-only focus:not-sr-only focus:block focus:bg-primary focus:p-md-3 focus:text-label-large focus:text-on-primary"
      >
        Saltar al contenido
      </a>

      <header className="border-b border-outline-variant bg-surface">
        <div className="mx-auto flex h-16 w-full max-w-5xl items-center justify-between gap-md-4 px-md-4 md:px-md-6">
          <p className="text-title-large text-on-surface">Mi cuaderno de ruta</p>
          <span className="inline-flex min-h-8 items-center rounded-sm border border-outline px-md-3 text-label-large text-on-surface-variant">
            Material Design 3
          </span>
        </div>
      </header>

      <main
        id="contenido"
        tabIndex={-1}
        className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-md-6 px-md-4 py-md-8 md:px-md-6 md:py-md-12"
      >
        <section
          aria-labelledby="titulo-pantalla"
          className="rounded-md bg-surface-container-lowest p-md-4 shadow-elevation-1 md:p-md-6"
        >
          <h1
            id="titulo-pantalla"
            className="text-headline-small text-on-surface md:text-headline-medium"
          >
            Mi cuaderno de ruta
          </h1>
          <p className="mt-md-3 max-w-[60ch] text-body-large text-on-surface-variant">
            La interfaz está en construcción. Esta es la base del proyecto: React, Vite y
            Tailwind CSS con los tokens de Material Design 3 de{' '}
            <code className="text-label-large">design/system.md</code>.
          </p>
          <p className="mt-md-2 max-w-[60ch] text-body-medium text-on-surface-variant">
            Todavía no hay fletes, gastos, abonos ni saldos: cada pantalla se implementará en
            su propia unidad de trabajo.
          </p>
        </section>
      </main>

      <footer className="border-t border-outline-variant bg-surface-container-low">
        <div className="mx-auto w-full max-w-5xl px-md-4 py-md-4 md:px-md-6">
          <p className="text-body-small text-on-surface-variant">
            Color, tipografía, forma, elevación y espaciado según el sistema de diseño del
            proyecto.
          </p>
        </div>
      </footer>
    </div>
  )
}

export default App
