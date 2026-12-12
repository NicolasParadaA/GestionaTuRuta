import { Card } from 'primereact/card'
import { Link } from 'react-router'
import { formatDecimal, formatMoney } from '../../../lib/number'
import { cn } from '../../../lib/utils'
import type { Trip } from '../domain/trip'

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
 * Queda fuera lo que aún no tiene regla o prueba propias: la etiqueta de avance («Terminado» /
 * «Por completar»), el grupo «Fecha por completar» (P5) y el orden por fecha (P4).
 */

/** La fecha guardada es `YYYY-MM-DD`; el sufijo `T00:00:00` la lee como hora local, sin correr el día. */
const dateFormat = new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'long', year: 'numeric' })

/** Una fecha como «14 de mayo de 2026», o `''` si el valor guardado no es una fecha legible. */
const formatDate = (date: string): string => {
  const parsed = new Date(`${date}T00:00:00`)
  return Number.isNaN(parsed.getTime()) ? '' : dateFormat.format(parsed)
}

/** Guía y fecha del flete, en una sola línea, con las partes que sí existen. */
const headingOf = (trip: Trip): string => {
  const parts: string[] = []
  if (trip.guide !== '') parts.push(`Guía ${trip.guide}`)
  const date = trip.date === '' ? '' : formatDate(trip.date)
  if (date !== '') parts.push(date)
  return parts.join(' · ')
}

/** Recorrido «origen → destino»; si falta un extremo se muestra el que existe, sin flecha. */
const routeOf = (trip: Trip): string => {
  if (trip.origin !== '' && trip.destination !== '') return `${trip.origin} → ${trip.destination}`
  if (trip.origin !== '') return trip.origin
  return trip.destination
}

/**
 * Con qué se nombra el flete en el enlace: el recorrido si lo tiene, o lo que la fila sí sepa de
 * él. Un flete sin ningún dato igual se puede abrir, y su enlace lo dice sin inventar texto.
 */
const linkNameOf = (trip: Trip): string => {
  const route = routeOf(trip)
  if (route !== '') return route
  const heading = headingOf(trip)
  return heading !== '' ? heading : 'sin datos'
}

/** Un dato del flete con su rótulo, tal como el artboard lo presenta bajo el recorrido. */
type Fact = { label: string; value: string }

/** Los datos del artboard que solo aparecen cuando tienen valor: sin kilos no hay «Kilos». */
const factsOf = (trip: Trip): Fact[] => {
  const facts: Fact[] = [
    { label: 'Producto', value: trip.product },
    { label: 'Kilos', value: trip.weight === null ? '' : `${formatDecimal(trip.weight)} kg` },
    { label: 'Hora de salida', value: trip.departure },
    { label: 'Hora de llegada', value: trip.arrival },
  ]
  return facts.filter((fact) => fact.value !== '')
}

export function TripRow({ trip, balance }: { trip: Trip; balance: number }) {
  const heading = headingOf(trip)
  const route = routeOf(trip)
  const facts = factsOf(trip)

  return (
    <li>
      <Card pt={{ content: { className: 'flex flex-col gap-md-6' } }}>
        {(heading !== '' || route !== '') && (
          <div className="grid gap-md-1">
            {heading !== '' && <p className="text-body-small text-on-surface-variant">{heading}</p>}
            {route !== '' && (
              <div className="text-title-medium text-balance leading-snug break-words">{route}</div>
            )}
          </div>
        )}

        {facts.length > 0 && (
          <dl className="grid grid-cols-2 gap-md-3">
            {facts.map((fact) => (
              <div key={fact.label} className="min-w-0">
                <dt className="text-body-small text-on-surface-variant">{fact.label}</dt>
                <dd className="mt-md-1 text-title-small break-words text-on-surface">{fact.value}</dd>
              </div>
            ))}
          </dl>
        )}

        {trip.notes !== '' && (
          <p className="text-body-medium break-words text-on-surface-variant">
            <span className="text-title-small text-on-surface">Observaciones: </span>
            {trip.notes}
          </p>
        )}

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
      </Card>
    </li>
  )
}
