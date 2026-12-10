import { CirclePlus, Truck } from 'lucide-react'
import { Link } from 'react-router'
import { Button } from '../components/ui/button'
import { Card, CardDescription, CardHeader } from '../components/ui/card'

/**
 * Inicio (P0): pantalla de entrada con las dos acciones del flete.
 *
 * Reproduce solo la pantalla de inicio de `design/trucker-notebook/06-material-mobile.html`.
 * Cada acción es una `Card` de shadcn/ui y su botón también es de la librería: `Button` con
 * `asChild` sobre el `Link`, de modo que el control siga siendo un enlace —conserva el `href`, se
 * abre en otra pestaña y el navegador lo anuncia como enlace— aunque se vea como el botón. El
 * ayudante de cada acción cuelga del enlace por `aria-describedby` y se dibuja con
 * `CardDescription`, que es la parte de la tarjeta que la librería le da al texto secundario.
 */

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

      <div className="mt-md-6 grid gap-md-4 sm:grid-cols-2">
        <Card>
          <CardHeader>
            <Button asChild className="w-full">
              <Link to="/fletes/nuevo" aria-describedby="inicio-ayuda-nuevo">
                <CirclePlus aria-hidden="true" className="size-5" />
                Nuevo flete
              </Link>
            </Button>
            <CardDescription id="inicio-ayuda-nuevo">
              Anota un viaje nuevo. Puedes dejar datos para después.
            </CardDescription>
          </CardHeader>
        </Card>

        <Card>
          <CardHeader>
            <Button asChild variant="secondary" className="w-full">
              <Link to="/fletes" aria-describedby="inicio-ayuda-fletes">
                <Truck aria-hidden="true" className="size-5" />
                Ver mis fletes
              </Link>
            </Button>
            <CardDescription id="inicio-ayuda-fletes">
              Busca tus viajes por fecha y consulta sus detalles.
            </CardDescription>
          </CardHeader>
        </Card>
      </div>
    </section>
  )
}
