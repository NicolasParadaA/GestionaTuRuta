import { Button } from 'primereact/button'
import { formatDate } from '../../../lib/date'
import type { Expense } from '../domain/expense'
import type { Trip } from '../domain/trip'
import { ExpenseFields } from './ExpenseFields'

/**
 * Un flete nombrado por su fecha —«Flete del 14 de junio de 2026»—, que es lo que el conductor
 * reconoce de un viaje cuando lo busca en una lista. Sin fecha es «Flete sin fecha»: el flete puede
 * guardarse sin ella, y un selector con una opción en blanco no se podría elegir.
 */
const tripLabel = (trip: Trip): string => {
  const date = formatDate(trip.date)
  return date === '' ? 'Flete sin fecha' : `Flete del ${date}`
}

/**
 * El selector de flete. Es un `<select>` nativo y no uno de PrimeReact, por la misma razón que los
 * casilleros son `<input>` y `<textarea>` nativos: en el teléfono abre la rueda del sistema —el
 * control que dibuja el artboard— y no necesita JavaScript para funcionar.
 */
const selectClass =
  'h-12 w-full min-w-0 rounded-md border border-input bg-transparent px-3 text-base shadow-xs outline-none transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm'

type RowProps = {
  expense: Expense
  /** La fecha del flete de este gasto: la que el gasto sigue mientras no tenga una propia. */
  tripDate: string
  /** La posición que el chofer ve en el rótulo del grupo: la del `legend`, «Gasto 2» y no un id. */
  position: number
  /** Los fletes guardados, que son las opciones del selector. */
  trips: readonly Trip[]
  onChange: (expense: Expense) => void
  /** Pide eliminar este gasto: la confirmación la resuelve la pantalla, no la fila. */
  onDelete: (id: string) => void
}

/**
 * Una fila de «Gastos»: el grupo «Gasto N» con la fecha, el concepto, el monto y el flete opcional.
 *
 * Los casilleros dicen lo que la fila tiene ahora, así que no hace falta una ficha que repita lo
 * mismo arriba. El monto escrito no se reformatea en la casilla: el chofer sigue viendo lo que
 * tecleó, y el punto de miles aparece cuando el gasto se vuelve a leer de lo guardado.
 */
export function ExpenseRow({ expense, tripDate, position, trips, onChange, onDelete }: RowProps) {
  /** Reemplaza un dato del gasto de esta fila y deja los demás como están. */
  const update = (patch: Partial<Expense>) => onChange({ ...expense, ...patch })

  return (
    <li>
      <fieldset className="grid gap-md-4 rounded-md border border-outline-variant p-md-4 lg:gap-md-6 lg:p-md-6">
        <legend className="px-md-1 text-label-large text-on-surface-variant">
          Gasto {position}
        </legend>

        <div className="grid grid-cols-1 gap-md-4 sm:grid-cols-2 sm:gap-x-md-3 lg:grid-cols-4">
          <ExpenseFields expense={expense} tripDate={tripDate} onChange={onChange} />

          <div className="grid gap-2">
            <label
              htmlFor={`${expense.id}-trip`}
              className="text-sm leading-none font-medium"
            >
              Flete del gasto
            </label>
            <select
              id={`${expense.id}-trip`}
              className={selectClass}
              value={expense.tripId ?? ''}
              onChange={(event) => {
                const tripId = event.currentTarget.value
                // `null` y no `''`: el dominio dice «no es de ningún flete» con `null`, y un
                // texto vacío apuntaría a un flete cuya identidad es el vacío, que no existe.
                update({ tripId: tripId === '' ? null : tripId })
              }}
            >
              <option value="">Sin flete</option>
              {trips.map((trip) => (
                <option key={trip.id} value={trip.id}>
                  {tripLabel(trip)}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* `type="button"` por la misma razón que el de agregar: dentro del formulario, un botón
            sin tipo guardaría la lista en el mismo clic. */}
        <Button
          type="button"
          text
          severity="danger"
          onClick={() => onDelete(expense.id)}
          className="min-h-12 justify-self-start gap-md-2 text-(--red-700) hover:text-(--red-700)"
        >
          <i aria-hidden="true" className="pi pi-trash text-base" />
          Eliminar gasto {position}
        </Button>
      </fieldset>
    </li>
  )
}
