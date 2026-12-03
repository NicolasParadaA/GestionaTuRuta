import { CirclePlus, Truck } from 'lucide-react'
import { Link } from 'react-router'

/**
 * Inicio (P0): pantalla de entrada con las dos acciones del flete.
 *
 * Reproduce solo la pantalla de inicio de `design/trucker-notebook/06-material-mobile.html`.
 * Los botones van estilizados aquí a propósito: todavía no hay una segunda pantalla que
 * justifique extraer una primitiva compartida.
 */

/** Forma común de las dos acciones: botón MD3 de ancho completo dentro de su tarjeta. */
const actionBase =
  'inline-flex min-h-md-12 w-full items-center justify-center gap-md-2 rounded-full px-md-6 text-title-medium no-underline transition-colors hover:opacity-95'

export function HomeScreen() {
  return (
    <section aria-labelledby="inicio-titulo">
      <h1
        id="inicio-titulo"
        className="text-headline-medium text-balance text-on-surface"
      >
        ¿Qué necesitas hacer?
      </h1>
      <p className="mt-md-2 text-body-large text-on-surface-variant">
        Anota un flete nuevo o revisa los anteriores.
      </p>

      <div className="mt-md-6 grid gap-md-4">
        <div className="grid gap-md-2 rounded-md bg-surface-container-lowest p-md-4 shadow-elevation-1">
          <Link
            to="/fletes/nuevo"
            aria-describedby="inicio-ayuda-nuevo"
            className={`${actionBase} bg-primary text-on-primary`}
          >
            <CirclePlus aria-hidden="true" className="size-5" />
            Nuevo flete
          </Link>
          <p id="inicio-ayuda-nuevo" className="text-body-medium text-on-surface-variant">
            Anota un viaje nuevo. Puedes dejar datos para después.
          </p>
        </div>

        <div className="grid gap-md-2 rounded-md bg-surface-container-lowest p-md-4 shadow-elevation-1">
          <Link
            to="/fletes"
            aria-describedby="inicio-ayuda-fletes"
            className={`${actionBase} bg-secondary-container text-on-secondary-container`}
          >
            <Truck aria-hidden="true" className="size-5" />
            Ver mis fletes
          </Link>
          <p id="inicio-ayuda-fletes" className="text-body-medium text-on-surface-variant">
            Busca tus viajes por fecha y consulta sus detalles.
          </p>
        </div>
      </div>
    </section>
  )
}
