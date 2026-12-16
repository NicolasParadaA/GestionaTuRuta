import { Link } from 'react-router'
import { formatMoney } from '../../../lib/number'
import { cn } from '../../../lib/utils'
import { fuelSummaryOf } from '../domain/fuelEfficiency'
import type { Trip } from '../domain/trip'
import { TripFuelSummary } from './TripFuelSummary'
import { factsOf, headingOf, linkNameOf, routeOf } from './tripRowModel'

/**
 * Una fila de «Mis fletes»: muestra lo que el flete tiene anotado y calla lo que falta.
 *
 * La tarjeta usa superficies, bordes y radios nativos de Tailwind. En móvil apila los datos y el
 * bloque de saldo/enlace; en escritorio reparte los datos a la izquierda y el saldo con el enlace
 * a la derecha. Cada parte se omite entera cuando el flete no tiene ese dato.
 *
 * La fila sigue siendo un `<li>` y el enlace «Abrir» conserva su `href` y su nombre accesible.
 * El resumen de combustible es el mismo del editor (`TripFuelSummary`).
 */
export function TripRow({ trip, balance }: { trip: Trip; balance: number }) {
  const heading = headingOf(trip)
  const route = routeOf(trip)
  const facts = factsOf(trip)
  const fuelSummary = fuelSummaryOf(trip)

  return (
    <li>
      <article className="flex flex-col gap-4 rounded-xl border border-gray-200 bg-white p-4 lg:grid lg:grid-cols-3 lg:items-start lg:gap-4">
        <div className="flex min-w-0 flex-col gap-4 lg:col-span-2">
          {(heading !== '' || route !== '') && (
            <div className="flex flex-col gap-1">
              {heading !== '' && (
                <p className="text-xs font-medium text-gray-500">{heading}</p>
              )}
              {route !== '' && (
                <div className="text-base font-semibold leading-snug break-words text-gray-900">
                  {route}
                </div>
              )}
            </div>
          )}

          {facts.length > 0 && (
            <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {facts.map((fact) => (
                <div key={fact.label} className="min-w-0">
                  <dt className="text-xs font-medium text-gray-500">{fact.label}</dt>
                  <dd className="mt-1 text-sm font-medium break-words text-gray-900">
                    {fact.value}
                  </dd>
                </div>
              ))}
            </dl>
          )}

          <TripFuelSummary summary={fuelSummary} showEfficiency />

          {trip.notes !== '' && (
            <p className="text-sm break-words text-gray-600">
              <span className="font-medium text-gray-900">Observaciones: </span>
              {trip.notes}
            </p>
          )}
        </div>

        <div className="flex flex-col gap-3 border-t border-gray-200 pt-3 lg:col-span-1 lg:h-full lg:justify-between lg:border-l lg:border-t-0 lg:pl-4 lg:pt-0">
          <dl className="flex items-baseline justify-between gap-3">
            <dt className="text-xs font-medium text-gray-500">Saldo</dt>
            <dd
              className={cn(
                'text-lg font-semibold',
                balance < 0 ? 'text-red-600' : 'text-gray-900',
              )}
            >
              {formatMoney(balance)}
            </dd>
          </dl>

          <Link
            to={`/fletes/${trip.id}/editar`}
            aria-label={`Abrir flete ${linkNameOf(trip)}`}
            className="p-button p-component p-button-outlined flex min-h-12 w-full items-center justify-between"
          >
            Abrir
            <i aria-hidden="true" className="pi pi-chevron-right" />
          </Link>
        </div>
      </article>
    </li>
  )
}
