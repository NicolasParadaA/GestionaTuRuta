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
 * Los campos usan `InputText` y `InputTextarea` de PrimeReact y siguen asociados a sus etiquetas
 * HTML `<label htmlFor>`: la prueba E2E los encuentra por su nombre accesible, no por selector ni
 * por `data-testid`.
 *
 * Desde A1 el formulario también lleva los abonos del viaje, en su propio bloque (`TripAdvances`),
 * y desde la Historia 3a los gastos, en el suyo (`TripExpenses`). La lista de abonos es lo único que
 * vive en estado de React junto con la fecha del viaje: una lista que crece y se acorta no se puede
 * leer de un `FormData` ya enviado, y el resto del formulario sigue leyéndose al enviar, como antes.
 *
 * Desde la Historia 3b los gastos ya no se guardan dentro del flete: viven en la lista propia de
 * gastos, con el `tripId` de este viaje, y el editor los lee de ahí. Por eso los gastos que se editan
 * llegan a esta pantalla como una prop —la lista del viaje— y al guardar se escriben por
 * `replaceForTrip`, que reemplaza los de este flete y deja los demás como estaban.
 */

import { useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { Button } from 'primereact/button'
import { InputText } from 'primereact/inputtext'
import { InputTextarea } from 'primereact/inputtextarea'
import { newId } from '../../../lib/id'
import { formatDecimal, parseDecimal } from '../../../lib/number'
import { localStorageExpenseRepository } from '../data/localStorageExpenseRepository'
import { localStorageTripRepository } from '../data/localStorageTripRepository'
import type { Advance } from '../domain/advance'
import type { Expense } from '../domain/expense'
import type { Trip } from '../domain/trip'
import { TripAdvances, newAdvance } from './TripAdvances'
import { TripExpenses, newExpense } from './TripExpenses'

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
 * Los abonos llegan en estado y no del `FormData`: son una lista, y una fila que quedó entera vacía
 * se descarta aquí, para que un flete sin abonos no guarde filas en blanco.
 *
 * Los gastos **no** entran acá: desde la Historia 3b no viven en el flete. Llegan como parámetro
 * porque el campo `expenses` del flete sigue existiendo como heredado, y guardar el flete **no
 * puede vaciarlo**: es el único lugar donde están los gastos de quien todavía no migró —o de quien
 * no pudo, porque el almacén estaba lleno—, y borrarlos acá los perdería para siempre. La migración
 * es la única que lo vacía, y solo después de haber copiado.
 */
function readTrip(
  form: HTMLFormElement,
  id: string,
  advances: readonly Advance[],
  legacyExpenses: readonly Expense[],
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
    expenses: [...legacyExpenses],
  }
}

/**
 * Si el gasto tiene algo escrito.
 *
 * Una fila entera vacía se descarta al guardar, igual que en los abonos: el formulario siempre
 * muestra una fila para que se pueda anotar el primero, y guardar sin escribir nada no puede dejar
 * un gasto «por completar» que nadie anotó.
 */
const hasContent = (expense: Expense): boolean =>
  expense.date !== '' || expense.concept !== '' || expense.amount !== null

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
 * nuevo: de ahí salen los valores iniciales de cada control y el título de la pantalla. `expenses`
 * son los gastos guardados de ese flete —la lista propia, ya filtrada por su `tripId`—, y llegan
 * como prop porque no viven en el flete desde la Historia 3b.
 */
function TripForm({
  trip,
  expenses: savedExpenses,
}: {
  trip: Trip | null
  expenses: readonly Expense[]
}) {
  const navigate = useNavigate()
  const editing = trip !== null

  /**
   * La fecha del viaje. Es el único de los nueve campos que vive en estado, y no por capricho: los
   * gastos la proponen y la siguen mientras no tengan fecha propia (G7), y eso no se puede resolver
   * desde un `FormData` que todavía no existe. Los otros ocho se siguen leyendo al enviar.
   */
  const [date, setDate] = useState(trip === null ? '' : trip.date)

  /**
   * La identidad del flete que se está anotando, generada una sola vez por formulario: reintentar
   * después de un fallo de escritura no puede crear un segundo flete.
   */
  const createdId = useRef<string | null>(null)

  /**
   * Los abonos que se están editando. Un flete nuevo —o uno guardado que todavía no tiene
   * abonos— arranca con una fila vacía, que al guardar se descarta si nadie escribió nada.
   */
  const [advances, setAdvances] = useState<Advance[]>(() =>
    trip === null || trip.advances.length === 0 ? [newAdvance()] : [...trip.advances],
  )

  /**
   * Los gastos que se están editando: los del flete en la lista nueva y, si la migración no pudo
   * copiarlos —almacén lleno, modo privado—, los heredados que todavía viven dentro del flete.
   *
   * Ese segundo caso es el que evita la pérdida: el editor los muestra como filas propias con sus
   * mismas identidades, así que guardar los vuelve a escribir en la lista nueva en vez de borrarlos.
   * Sin esto, el formulario abriría vacío, la migración se completaría recién al guardar y el mismo
   * guardado descartaría lo que acababa de copiar.
   */
  const [expenses, setExpenses] = useState<Expense[]>(() => {
    if (savedExpenses.length > 0) return [...savedExpenses]
    if (trip !== null && trip.expenses.length > 0) {
      return trip.expenses.map((expense) => ({ ...expense, tripId: trip.id }))
    }
    return [newExpense()]
  })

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

          // Los gastos se escriben por su propio repositorio, y solo los que tienen algo escrito: la
          // fila vacía del formulario se descarta acá, antes de tocar lo guardado.
          const expensesToSave = expenses.filter(hasContent)

          // Un flete nuevo se anota con una identidad que se genera **una sola vez** por formulario.
          // Si la segunda escritura falla —el almacén lleno, el modo privado—, el flete ya quedó
          // guardado y el formulario sigue a la vista; reintentar con la misma identidad lo
          // actualiza en lugar de dejar un flete duplicado.
          if (trip === null) {
            const id = (createdId.current ??= newId())
            const created = readTrip(event.currentTarget, id, advances, [])

            // Los gastos **primero** y el flete al final, que es el orden que hace visible el
            // fallo menos malo: si la segunda escritura no llega —el almacén lleno, el modo
            // privado—, quedan gastos que apuntan a un flete que no existe (se ven en «Gastos»
            // junto a los que no son de ningún viaje) en vez de un flete sin los gastos que el
            // chofer acababa de anotar. Reintentar reusa la misma identidad y completa la faena.
            localStorageExpenseRepository.replaceForTrip(id, expensesToSave)
            localStorageTripRepository.save(created)
            navigate('/fletes')
            return
          }

          // Una corrección se guarda con la identidad del flete abierto —nunca con una nueva—
          // por `update`, que reemplaza ese flete en vez de agregar otro. Si el `id` ya no está
          // guardado, `update` no escribe nada y esta pantalla no vuelve a la lista: los valores
          // escritos siguen a la vista, en vez de perderse como si se hubieran guardado.
          const edited = readTrip(event.currentTarget, trip.id, advances, trip.expenses)
          if (!localStorageTripRepository.update(edited)) return

          // Los gastos de este flete se reemplazan por los que quedaron en el formulario; los de los
          // demás fletes y los que no son de ningún viaje no se tocan.
          localStorageExpenseRepository.replaceForTrip(edited.id, expensesToSave)
          navigate('/fletes')
        }}
      >
        <h2 className="text-title-medium text-on-surface">Datos del flete</h2>

        <div className="grid grid-cols-1 gap-md-4 sm:grid-cols-2 sm:gap-x-md-3">
          <div className="grid gap-2">
            <label htmlFor="date" className="text-sm leading-none font-medium">
              Fecha
            </label>
            <InputText
              id="date"
              className="h-12 w-full min-w-0"
              name="date"
              type="date"
              value={date}
              onChange={(event) => setDate(event.currentTarget.value)}
            />
          </div>

          <div className="grid gap-2">
            <label htmlFor="guide" className="text-sm leading-none font-medium">
              N.º de guía
            </label>
            <InputText
              id="guide"
              className="h-12 w-full min-w-0"
              name="guide"
              type="text"
              maxLength={guideLimit}
              spellCheck={false}
              placeholder="Por completar"
              defaultValue={saved('guide')}
            />
          </div>

          <div className="grid gap-2">
            <label htmlFor="origin" className="text-sm leading-none font-medium">
              Origen
            </label>
            <InputText
              id="origin"
              className="h-12 w-full min-w-0"
              name="origin"
              type="text"
              maxLength={textLimit}
              placeholder="Ej.: Maipú"
              defaultValue={saved('origin')}
            />
          </div>

          <div className="grid gap-2">
            <label htmlFor="destination" className="text-sm leading-none font-medium">
              Destino
            </label>
            <InputText
              id="destination"
              className="h-12 w-full min-w-0"
              name="destination"
              type="text"
              maxLength={textLimit}
              placeholder="Por completar"
              defaultValue={saved('destination')}
            />
          </div>

          <div className="grid gap-2">
            <label htmlFor="product" className="text-sm leading-none font-medium">
              Producto
            </label>
            <InputText
              id="product"
              className="h-12 w-full min-w-0"
              name="product"
              type="text"
              maxLength={textLimit}
              spellCheck={false}
              placeholder="ca-24 Asfalto"
              defaultValue={saved('product')}
            />
          </div>

          <div className="grid gap-2">
            <label htmlFor="weight" className="text-sm leading-none font-medium">
              Kilos (kg)
            </label>
            <InputText
              id="weight"
              className="h-12 w-full min-w-0"
              name="weight"
              type="text"
              inputMode="decimal"
              placeholder="Por completar"
              defaultValue={savedWeight}
            />
          </div>

          <div className="grid gap-2">
            <label htmlFor="departure" className="text-sm leading-none font-medium">
              Hora de salida
            </label>
            <InputText
              id="departure"
              className="h-12 w-full min-w-0"
              name="departure"
              type="time"
              defaultValue={saved('departure')}
            />
          </div>

          <div className="grid gap-2">
            <label htmlFor="arrival" className="text-sm leading-none font-medium">
              Hora de llegada
            </label>
            <InputText
              id="arrival"
              className="h-12 w-full min-w-0"
              name="arrival"
              type="time"
              defaultValue={saved('arrival')}
            />
          </div>

          <div className="col-span-full grid gap-2">
            <label htmlFor="notes" className="text-sm leading-none font-medium">
              Observaciones
            </label>
            <InputTextarea
              id="notes"
              className="field-sizing-content min-h-16 w-full"
              name="notes"
              rows={4}
              maxLength={notesLimit}
              placeholder="Descarga, regreso, próxima carga…"
              defaultValue={saved('notes')}
            />
          </div>
        </div>

        <TripAdvances advances={advances} onChange={setAdvances} />

        <TripExpenses expenses={expenses} onChange={setExpenses} tripDate={date} />

        <Button type="submit" size="large" className="h-14 w-full justify-center border-(--blue-600) bg-(--blue-600) hover:border-(--blue-700) hover:bg-(--blue-700)">
          Guardar avance
        </Button>
      </form>
    </section>
  )
}

/** Pantalla «Nuevo flete»: el formulario sin flete de partida, que se guarda como uno nuevo. */
export function NewTripScreen() {
  return <TripForm trip={null} expenses={[]} />
}

/**
 * Pantalla de un flete guardado (P6a): el mismo formulario, con los datos del flete que nombra
 * la dirección. El flete se busca en el puerto —que ya sabía listar— por su `id`, y sus gastos en
 * el repositorio de gastos por el `tripId` del flete (Historia 3b).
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

  // Los gastos de este flete son los de la lista propia que lo apuntan; la migración ya corrió al
  // leerlos, porque es el repositorio de gastos el que la ejecuta.
  const expenses = localStorageExpenseRepository
    .list()
    .filter((expense) => expense.tripId === trip.id)

  return <TripForm trip={trip} expenses={expenses} />
}
