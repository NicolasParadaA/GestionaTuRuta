/**
 * Pantalla del formulario del flete (P1a, P1b, P6a): los mismos nueve campos sirven para anotar
 * un flete nuevo y para volver a abrir uno ya guardado.
 *
 * Reproduce el bloque de datos del flete del artboard `design/trucker-notebook/06-material-mobile.html`.
 * Desde P1b el submit construye un `Trip` con lo que se escribió, lo guarda por el puerto
 * `TripRepository` y se va a «Mis fletes». No hay campo obligatorio: CA1 acepta un formulario
 * vacío, así que nada aquí valida.
 *
 * Desde P6a el formulario también se abre para un flete guardado: `EditTripScreen` busca en el
 * puerto el flete que nombra la dirección y le entrega sus datos a este mismo formulario, que
 * los presenta como valores iniciales. No hay una segunda pantalla con nueve campos repetidos,
 * porque el formulario es el mismo y solo cambia de dónde salen sus valores y qué hace el botón.
 *
 * Desde P6b ese mismo botón guarda las dos cosas: un flete nuevo se anota con una identidad
 * recién creada y uno que ya existe se guarda con la suya, por `update`, que reemplaza el
 * guardado en lugar de agregar otro (CA3). Por eso la corrección alcanza solo al flete abierto:
 * lo que el formulario muestra de un flete guardado son sus datos, así que los campos que nadie
 * tocó vuelven a guardarse tal como llegaron.
 *
 * Los controles son nativos y cada uno se asocia a su `<label htmlFor>`: la prueba E2E los
 * encuentra por su nombre accesible, no por selector ni por `data-testid`.
 *
 * Desde A1 el formulario también lleva los abonos del viaje, en su propio bloque (`TripAdvances`).
 * Son lo único que vive en estado de React: una lista que crece y se acorta no se puede leer de un
 * `FormData` ya enviado, y el resto del formulario sigue leyéndose al enviar, como antes.
 */

import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { newId } from '../../../lib/id'
import { formatDecimal, parseDecimal } from '../../../lib/number'
import { localStorageTripRepository } from '../data/localStorageTripRepository'
import type { Advance } from '../domain/advance'
import type { Expense } from '../domain/expense'
import type { Trip } from '../domain/trip'
import { TripAdvances, newAdvance } from './TripAdvances'
import { TripExpenses, newExpense } from './TripExpenses'
import { fieldControl, fieldLabel, fieldWrapper } from './fieldStyles'

/** Los campos de texto del formulario, que son todos menos los kilos. */
type TextField = 'date' | 'guide' | 'origin' | 'destination' | 'product' | 'departure' | 'arrival' | 'notes'

/**
 * Builds a `Trip` from the form's own values, which are tagged with the field names of the
 * domain. Every control is a text control reading `''` when empty, and `parseDecimal` turns
 * that silence into `null` instead of the `NaN` of a failed parse. The weight is parsed here
 * and nowhere else: it is the only quantity of the nine fields, and the domain keeps a number.
 *
 * La identidad entra por parámetro y no se genera aquí: al anotar un flete nuevo es una recién
 * creada, y al corregir uno guardado es la que ese flete ya tenía.
 *
 * Los abonos y los gastos llegan en estado y no del `FormData`: son listas, y una fila que quedó
 * entera vacía se descarta aquí, para que un flete sin abonos ni gastos no guarde filas en blanco.
 */
function readTrip(
  form: HTMLFormElement,
  id: string,
  advances: readonly Advance[],
  expenses: readonly Expense[],
): Trip {
  const data = new FormData(form)
  const text = (field: string): string => {
    const value = data.get(field)
    return typeof value === 'string' ? value : ''
  }

  return {
    id,
    date: text('date'),
    guide: text('guide'),
    origin: text('origin'),
    destination: text('destination'),
    product: text('product'),
    weight: parseDecimal(text('weight')),
    departure: text('departure'),
    arrival: text('arrival'),
    notes: text('notes'),
    advances: advances.filter(
      (advance) => advance.date !== '' || advance.concept !== '' || advance.amount !== null,
    ),
    expenses: expenses.filter(
      (expense) => expense.date !== '' || expense.concept !== '' || expense.amount !== null,
    ),
  }
}

const submitButton =
  'inline-flex min-h-md-12 w-full items-center justify-center rounded-full bg-primary px-md-6 text-title-medium text-on-primary transition-opacity hover:opacity-95'

/**
 * Topes de largo de los casilleros. Son deliberadamente generosos: cortan el párrafo que se pegó
 * por error y no cortan nada que un chofer escriba de verdad. Una dirección de descarga completa
 * —«Ruta 5 Norte Km 12, Bodega 3, sector industrial, San Bernardo»— entra entera.
 *
 * No hay campos obligatorios ni reglas de «solo letras» o «solo números»: un flete se puede
 * guardar casi vacío, y «ca-24 Asfalto» es un producto real con guion y dígitos.
 */
const guideLimit = 40
const textLimit = 120
const notesLimit = 500

/**
 * El formulario del flete. `trip` es el flete que se está mirando, o `null` cuando se anota uno
 * nuevo: de ahí salen los valores iniciales de cada control y el título de la pantalla.
 */
function TripForm({ trip }: { trip: Trip | null }) {
  const navigate = useNavigate()
  const editing = trip !== null

  /**
   * Los abonos que se están editando. Un flete nuevo —o uno guardado que todavía no tiene
   * abonos— arranca con una fila vacía, que al guardar se descarta si nadie escribió nada.
   */
  const [advances, setAdvances] = useState<Advance[]>(() =>
    trip === null || trip.advances.length === 0 ? [newAdvance()] : [...trip.advances],
  )

  /** Los gastos que se están editando, con la misma regla: un flete sin gastos muestra una fila vacía. */
  const [expenses, setExpenses] = useState<Expense[]>(() =>
    trip === null || trip.expenses.length === 0 ? [newExpense()] : [...trip.expenses],
  )

  /** Lo guardado en un campo de texto, o el vacío de un flete que todavía no existe. */
  const saved = (field: TextField): string => (trip === null ? '' : trip[field])

  /**
   * Los kilos tal como los lee el chofer en la fila, con el punto de miles de es-CL, para que
   * el número se vea igual en las dos pantallas. `parseDecimal` los vuelve a leer como 28000.
   */
  const savedWeight = trip === null || trip.weight === null ? '' : formatDecimal(trip.weight)

  return (
    <section aria-labelledby="trip-form-title">
      <h1 id="trip-form-title" className="text-headline-medium text-balance text-on-surface">
        {editing ? 'Editar flete' : 'Nuevo flete'}
      </h1>
      <p className="mt-md-2 text-body-large text-on-surface-variant">
        {editing
          ? 'Estos son los datos guardados de este flete.'
          : 'Escribe lo que tengas a mano. El resto puede esperar.'}
      </p>

      <form
        className="mt-md-4 grid gap-md-4 rounded-md border border-outline-variant bg-surface-container-lowest p-md-4"
        onSubmit={(event) => {
          event.preventDefault()

          // Un flete nuevo se anota con una identidad recién creada y se suma a la lista.
          if (trip === null) {
            localStorageTripRepository.save(
              readTrip(event.currentTarget, newId(), advances, expenses),
            )
            navigate('/fletes')
            return
          }

          // Una corrección se guarda con la identidad del flete abierto —nunca con una nueva—
          // por `update`, que reemplaza ese flete en vez de agregar otro. Si el `id` ya no está
          // guardado, `update` no escribe nada y esta pantalla no vuelve a la lista: los valores
          // escritos siguen a la vista, en vez de perderse como si se hubieran guardado.
          if (localStorageTripRepository.update(
            readTrip(event.currentTarget, trip.id, advances, expenses),
          ))
            navigate('/fletes')
        }}
      >
        <h2 className="text-title-medium text-on-surface">Datos del flete</h2>

        <div className="grid grid-cols-1 gap-md-4 sm:grid-cols-2 sm:gap-x-md-3">
          <div className={fieldWrapper}>
            <label htmlFor="date" className={fieldLabel}>
              Fecha
            </label>
            <input id="date" name="date" type="date" defaultValue={saved('date')} className={fieldControl} />
          </div>

          <div className={fieldWrapper}>
            <label htmlFor="guide" className={fieldLabel}>
              N.º de guía
            </label>
            <input
              id="guide"
              name="guide"
              type="text"
              maxLength={guideLimit}
              spellCheck={false}
              placeholder="Por completar"
              defaultValue={saved('guide')}
              className={fieldControl}
            />
          </div>

          <div className={fieldWrapper}>
            <label htmlFor="origin" className={fieldLabel}>
              Origen
            </label>
            <input
              id="origin"
              name="origin"
              type="text"
              maxLength={textLimit}
              placeholder="Ej.: Maipú"
              defaultValue={saved('origin')}
              className={fieldControl}
            />
          </div>

          <div className={fieldWrapper}>
            <label htmlFor="destination" className={fieldLabel}>
              Destino
            </label>
            <input
              id="destination"
              name="destination"
              type="text"
              maxLength={textLimit}
              placeholder="Por completar"
              defaultValue={saved('destination')}
              className={fieldControl}
            />
          </div>

          <div className={fieldWrapper}>
            <label htmlFor="product" className={fieldLabel}>
              Producto
            </label>
            <input
              id="product"
              name="product"
              type="text"
              maxLength={textLimit}
              spellCheck={false}
              placeholder="ca-24 Asfalto"
              defaultValue={saved('product')}
              className={fieldControl}
            />
          </div>

          <div className={fieldWrapper}>
            <label htmlFor="weight" className={fieldLabel}>
              Kilos (kg)
            </label>
            <input
              id="weight"
              name="weight"
              type="text"
              inputMode="decimal"
              placeholder="Por completar"
              defaultValue={savedWeight}
              className={fieldControl}
            />
          </div>

          <div className={fieldWrapper}>
            <label htmlFor="departure" className={fieldLabel}>
              Hora de salida
            </label>
            <input
              id="departure"
              name="departure"
              type="time"
              defaultValue={saved('departure')}
              className={fieldControl}
            />
          </div>

          <div className={fieldWrapper}>
            <label htmlFor="arrival" className={fieldLabel}>
              Hora de llegada
            </label>
            <input
              id="arrival"
              name="arrival"
              type="time"
              defaultValue={saved('arrival')}
              className={fieldControl}
            />
          </div>

          <div className={`${fieldWrapper} col-span-full`}>
            <label htmlFor="notes" className={fieldLabel}>
              Observaciones
            </label>
            <textarea
              id="notes"
              name="notes"
              rows={4}
              maxLength={notesLimit}
              placeholder="Descarga, regreso, próxima carga…"
              defaultValue={saved('notes')}
              className={fieldControl}
            />
          </div>
        </div>

        <TripAdvances advances={advances} onChange={setAdvances} />

        <TripExpenses expenses={expenses} onChange={setExpenses} />

        <button type="submit" className={submitButton}>
          Guardar avance
        </button>
      </form>
    </section>
  )
}

/** Pantalla «Nuevo flete»: el formulario sin flete de partida, que se guarda como uno nuevo. */
export function NewTripScreen() {
  return <TripForm trip={null} />
}

/**
 * Pantalla de un flete guardado (P6a): el mismo formulario, con los datos del flete que nombra
 * la dirección. El flete se busca en el puerto —que ya sabía listar— por su `id`.
 *
 * Si el `id` no está guardado no se dibuja el formulario vacío: un formulario en blanco bajo una
 * dirección de edición se ve como un flete sin datos y, al guardarlo, crearía otro flete encima
 * del que se quería abrir. Se muestra un aviso corto y la vuelta a la lista.
 */
export function EditTripScreen() {
  const { tripId = '' } = useParams()
  const trip = localStorageTripRepository.list().find((saved) => saved.id === tripId)

  if (trip === undefined) {
    return (
      <section aria-labelledby="edit-trip-missing-title">
        <h1 id="edit-trip-missing-title" className="text-headline-medium text-balance text-on-surface">
          No encontramos ese flete
        </h1>
        <p className="mt-md-2 text-body-large text-on-surface-variant">
          Puede que no se haya guardado, o que ya no esté en este teléfono.
        </p>
        <Link
          to="/fletes"
          className="mt-md-4 inline-flex min-h-md-12 items-center rounded-full border border-outline px-md-6 text-title-medium text-primary"
        >
          Volver a Mis fletes
        </Link>
      </section>
    )
  }

  return <TripForm trip={trip} />
}
