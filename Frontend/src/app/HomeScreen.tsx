import { Link } from 'react-router'

/**
 * Inicio: entrada al cuaderno con las tres acciones disponibles (crear un flete, revisar los
 * fletes o revisar los gastos). En móvil cada tarjeta es un enlace local; en escritorio la barra
 * superior repite los destinos. Sin funciones ni datos de ejemplo.
 */
export function HomeScreen() {
  return (
    <div>
      <header className="border-b border-gray-200 bg-white px-4 py-4 lg:hidden">
        <p className="text-base font-semibold text-gray-900">Mi cuaderno de ruta</p>
        <p className="mt-1 text-xs font-medium text-gray-500">
          Anota lo que sabes. Completa el resto en ruta.
        </p>
      </header>

      <section aria-labelledby="inicio-titulo" className="px-4 pb-8 pt-6 lg:px-0 lg:py-0">
        <h1
          id="inicio-titulo"
          className="text-2xl font-semibold text-gray-900 lg:text-3xl"
        >
          ¿Qué necesitas hacer?
        </h1>
        <p className="mt-1 text-sm text-gray-600">
          Anota un flete nuevo o revisa los anteriores.
        </p>

        <div className="mt-6 grid gap-4 lg:mt-8 lg:max-w-4xl">
          <Link
            to="/fletes/nuevo"
            aria-labelledby="inicio-accion-nuevo"
            aria-describedby="inicio-ayuda-nuevo"
            className="flex min-h-24 items-center justify-between gap-4 rounded-xl bg-blue-600 p-4 text-white transition-colors hover:bg-blue-700"
          >
            <span className="flex min-w-0 items-center gap-3">
              <i aria-hidden="true" className="pi pi-plus-circle text-2xl" />
              <span className="flex min-w-0 flex-col">
                <span id="inicio-accion-nuevo" className="text-xl font-semibold">
                  Nuevo flete
                </span>
                <span id="inicio-ayuda-nuevo" className="mt-1 text-sm text-blue-100">
                  Anota los datos que tengas a mano
                </span>
              </span>
            </span>
            <i aria-hidden="true" className="pi pi-chevron-right text-xl" />
          </Link>

          <div className="grid gap-3 sm:grid-cols-2">
            <Link
              to="/fletes"
              aria-labelledby="inicio-accion-fletes"
              aria-describedby="inicio-ayuda-fletes"
              className="flex min-h-20 items-center justify-between gap-3 rounded-xl border border-gray-200 bg-white p-4 transition-colors hover:bg-gray-50"
            >
              <span className="flex min-w-0 items-center gap-3">
                <i aria-hidden="true" className="pi pi-truck text-2xl text-blue-600" />
                <span className="flex min-w-0 flex-col">
                  <span id="inicio-accion-fletes" className="text-base font-semibold text-gray-900">
                    Ver mis fletes
                  </span>
                  <span id="inicio-ayuda-fletes" className="mt-1 text-sm text-gray-600">
                    Busca tus viajes por fecha y consulta sus detalles.
                  </span>
                </span>
              </span>
              <i aria-hidden="true" className="pi pi-chevron-right text-gray-500" />
            </Link>

            <Link
              to="/gastos"
              aria-labelledby="inicio-accion-gastos"
              aria-describedby="inicio-ayuda-gastos"
              className="flex min-h-20 items-center justify-between gap-3 rounded-xl border border-gray-200 bg-white p-4 transition-colors hover:bg-gray-50"
            >
              <span className="flex min-w-0 items-center gap-3">
                <i aria-hidden="true" className="pi pi-receipt text-2xl text-blue-600" />
                <span className="flex min-w-0 flex-col">
                  <span id="inicio-accion-gastos" className="text-base font-semibold text-gray-900">
                    Ver mis gastos
                  </span>
                  <span id="inicio-ayuda-gastos" className="mt-1 text-sm text-gray-600">
                    Revisa combustible, peajes y otros gastos.
                  </span>
                </span>
              </span>
              <i aria-hidden="true" className="pi pi-chevron-right text-gray-500" />
            </Link>
          </div>
        </div>
      </section>
    </div>
  )
}
