import { Card } from 'primereact/card'
import { Link } from 'react-router'
import { formatMoney } from '../../../lib/number'
import { cn } from '../../../lib/utils'
import { fuelSummaryOf } from '../domain/fuelEfficiency'
import type { Trip } from '../domain/trip'
import { TripFuelSummary } from './TripFuelSummary'
import { factsOf, headingOf, linkNameOf, routeOf } from './tripRowModel'

/**
 * Una fila de «Mis fletes» (P2): muestra lo que el flete tiene anotado y calla lo que falta.
 *
 * La estructura sale de la tarjeta de flete del artboard aprobado
 * `design/trucker-notebook/06-material-mobile.html`, sección «Mis fletes»: guía y fecha arriba,
 * el recorrido origen → destino, los datos del flete en dos columnas y las observaciones al
 * final. Cada parte se omite entera cuando el flete no tiene ese dato: un campo vacío no
 * imprime «—» ni «Por completar», porque eso sería texto que parece dato sin serlo.
 *
 * La fila sigue siendo un `<li>` —la lista y su elemento son nativos y se conservan— y la tarjeta
 * que dibuja dentro es la `Card` de PrimeReact.
 *
 * Desde P6a la fila se abre (P6): lleva un enlace real a la dirección de ese flete, con su `id`,
 * así que el botón «atrás» del teléfono vuelve a la lista. El enlace conserva su `href`, se abre
 * en otra pestaña y el navegador lo anuncia como enlace; la clase `p-button` solo aporta la
 * superficie. El nombre accesible dice qué hace y sobre qué flete —«Abrir flete Maipú →
 * Rancagua»—, porque dos filas distintas no pueden anunciarse igual. El chevron va oculto para el
 * lector de pantalla: el nombre ya lo dice todo.
 *
 * El resumen de combustible es el mismo del editor (`TripFuelSummary`), con su «Rendimiento» en
 * km/L cuando se puede calcular y los avisos de carga incompleta o falta de cargas.
 *
 * Queda fuera lo que aún no tiene regla o prueba propias: la etiqueta de avance («Terminado» /
 * «Por completar»), el grupo «Fecha por completar» (P5) y el orden por fecha (P4).
 */

export function TripRow({ trip, balance }: { trip: Trip; balance: number }) {
  const heading = headingOf(trip)
  const route = routeOf(trip)
  const facts = factsOf(trip)
  const fuelSummary = fuelSummaryOf(trip)

  return (
    <li>
      <Card
        pt={{
          content: {
            className:
              'flex flex-col gap-md-6 lg:grid lg:grid-cols-[minmax(0,1fr)_240px] lg:items-start lg:gap-md-6',
          },
        }}
      >
        {/*
         * En móvil los dos grupos son `contents`: sus hijos participan del flex de la tarjeta
         * con el mismo orden y los mismos huecos que antes. En escritorio pasan a ser las dos
         * columnas de la tarjeta: datos a la izquierda y saldo con el enlace a la derecha.
         */}
        <div className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-md-6">
          {(heading !== '' || route !== '') && (
            <div className="grid gap-md-1">
              {heading !== '' && (
                <p className="text-body-small text-on-surface-variant">{heading}</p>
              )}
              {route !== '' && (
                <div className="text-title-medium text-balance leading-snug break-words">
                  {route}
                </div>
              )}
            </div>
          )}

          {facts.length > 0 && (
            <dl className="grid grid-cols-2 gap-md-3 lg:grid-cols-4">
              {facts.map((fact) => (
                <div key={fact.label} className="min-w-0">
                  <dt className="text-body-small text-on-surface-variant">{fact.label}</dt>
                  <dd className="mt-md-1 text-title-small break-words text-on-surface">
                    {fact.value}
                  </dd>
                </div>
              ))}
            </dl>
          )}

          <TripFuelSummary summary={fuelSummary} showEfficiency />

          {trip.notes !== '' && (
            <p className="text-body-medium break-words text-on-surface-variant">
              <span className="text-title-small text-on-surface">Observaciones: </span>
              {trip.notes}
            </p>
          )}
        </div>

        <div className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-md-4 lg:self-stretch lg:border-l lg:border-outline-variant lg:pl-md-6">
          {/* El saldo se muestra siempre, también en cero: es un dato, no un campo que falte. */}
          <div>
            <dl className="flex items-baseline justify-between gap-md-3">
              <dt className="text-body-small text-on-surface-variant">Saldo</dt>
              <dd
                className={cn(
                  'text-title-medium',
                  // En rojo solo cuando gastó de más: el color avisa que ese flete le costó plata de su bolsillo.
                  balance < 0 ? 'text-destructive' : 'text-on-surface',
                )}
              >
                {formatMoney(balance)}
              </dd>
            </dl>
          </div>

          <Link
            to={`/fletes/${trip.id}/editar`}
            aria-label={`Abrir flete ${linkNameOf(trip)}`}
            className="p-button p-component p-button-outlined flex min-h-12 w-full items-center justify-between"
          >
            Abrir
            <i aria-hidden="true" className="pi pi-chevron-right" />
          </Link>
        </div>
      </Card>
    </li>
  )
}
