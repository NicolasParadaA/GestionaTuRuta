import { Card } from 'primereact/card'
import { Link } from 'react-router'

/**
 * Inicio (P0): pantalla de entrada con las dos acciones del flete.
 *
 * Reproduce solo la pantalla de inicio de `design/trucker-notebook/06-material-mobile.html`.
 * Cada acción conserva un `Link` real para mantener su ruta, comportamiento de navegador y
 * semántica; la clase `p-button` aplica la apariencia de botón sin convertirlo en un `<button>`.
 * El texto de ayuda sigue vinculado al enlace por `aria-describedby`.
 */

export function HomeScreen() {
  return (
    <section aria-labelledby="inicio-titulo">
      <h1
        id="inicio-titulo"
        className="text-headline-medium text-balance text-on-surface lg:text-headline-large"
      >
        ¿Qué necesitas hacer?
      </h1>
      <p className="mt-md-2 text-body-large text-on-surface-variant">
        Anota un flete nuevo o revisa los anteriores.
      </p>

      <div className="mt-md-6 grid gap-md-4 sm:grid-cols-2 lg:mt-8 lg:gap-md-6">
        <Card>
          <Link
            to="/fletes/nuevo"
            aria-describedby="inicio-ayuda-nuevo"
            className="p-button p-component flex min-h-12 w-full items-center gap-md-2 bg-(--blue-600) hover:bg-(--blue-700)"
          >
            <i aria-hidden="true" className="pi pi-plus-circle" />
            <span>Nuevo flete</span>
          </Link>
          <p id="inicio-ayuda-nuevo" className="mt-md-2 text-body-small text-on-surface-variant">
            Anota un viaje nuevo. Puedes dejar datos para después.
          </p>
        </Card>

        <Card>
          <Link
            to="/fletes"
            aria-describedby="inicio-ayuda-fletes"
            className="p-button p-component p-button-secondary flex min-h-12 w-full items-center gap-md-2"
          >
            <i aria-hidden="true" className="pi pi-truck" />
            <span>Ver mis fletes</span>
          </Link>
          <p id="inicio-ayuda-fletes" className="mt-md-2 text-body-small text-on-surface-variant">
            Busca tus viajes por fecha y consulta sus detalles.
          </p>
        </Card>
      </div>
    </section>
  )
}
