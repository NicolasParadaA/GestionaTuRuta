import { useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { Button } from 'primereact/button'
import { newId } from '../../../lib/id'
import { localStorageExpenseRepository } from '../data/localStorageExpenseRepository'
import { localStorageTripRepository } from '../data/localStorageTripRepository'
import type { Advance } from '../domain/advance'
import type { Expense } from '../domain/expense'
import type { FuelLoad } from '../domain/fuelLoad'
import type { Trip } from '../domain/trip'
import { TripAdvances } from './TripAdvances'
import { TripDataFields } from './TripDataFields'
import { TripExpenses } from './TripExpenses'
import { TripFuel } from './TripFuel'
import { hasExpenseContent, newAdvance, newExpense, newFuelLoad } from './formDrafts'
import { formatSavedNumber, readTrip, type TextField } from './tripFormModel'

/**
 * El formulario del flete (P1a, P1b, P6a): los mismos nueve campos sirven para anotar un flete
 * nuevo y para volver a abrir uno ya guardado.
 *
 * `trip` es el flete que se está mirando, o `null` cuando se anota uno nuevo: de ahí salen los
 * valores iniciales de cada control y el título de la pantalla. `expenses` son los gastos
 * guardados de ese flete —la lista propia, ya filtrada por su `tripId`—, y llegan como prop
 * porque no viven en el flete desde la Historia 3b.
 *
 * Desde P6b el botón guarda las dos cosas: un flete nuevo se anota con una identidad recién creada
 * y uno que ya existe se guarda con la suya, por `update`, que reemplaza el guardado en lugar de
 * agregar otro (CA3). Por eso la corrección alcanza solo al flete abierto: lo que el formulario
 * muestra de un flete guardado son sus datos, así que los campos que nadie tocó vuelven a guardarse
 * tal como llegaron.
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
 * gastos, con el `tripId` de este viaje, y el editor los lee de ahí. Por eso al guardar se escriben
 * por `replaceForTrip`, que reemplaza los de este flete y deja los demás como estaban.
 */
export function TripForm({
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
   * Las cargas de combustible que se están editando. Igual que los abonos: un flete nuevo —o uno
   * guardado sin cargas— arranca con una fila vacía, que al guardar se descarta si nadie escribió
   * nada.
   */
  const [fuelLoads, setFuelLoads] = useState<FuelLoad[]>(() =>
    trip === null || trip.fuelLoads.length === 0 ? [newFuelLoad()] : [...trip.fuelLoads],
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
  const savedWeight = formatSavedNumber(trip?.weight ?? null)

  return (
    <section aria-labelledby="trip-form-title">
      <header className="border-b border-gray-200 bg-white px-4 py-3 lg:border-0 lg:bg-transparent lg:px-0 lg:py-0">
        <h1 id="trip-form-title" className="text-xl font-semibold text-gray-900 lg:text-3xl">
          {editing ? 'Editar flete' : 'Nuevo flete'}
        </h1>
        <p className="mt-1 text-sm text-gray-600">
          {editing
            ? 'Estos son los datos guardados de este flete.'
            : 'Escribe lo que tengas a mano. El resto puede esperar.'}
        </p>
        <nav
          aria-label="Secciones de fletes"
          className="mt-3 grid grid-cols-2 gap-1 rounded-md border border-gray-300 bg-gray-100 p-1 lg:hidden"
        >
          <Link
            to="/fletes/nuevo"
            aria-current={!editing ? 'page' : undefined}
            className={
              !editing
                ? 'flex min-h-9 items-center justify-center rounded-md bg-blue-600 px-3 py-2 text-xs font-medium text-white'
                : 'flex min-h-9 items-center justify-center rounded-md px-3 py-2 text-xs font-medium text-gray-600 hover:text-gray-900'
            }
          >
            Nuevo flete
          </Link>
          <Link
            to="/fletes"
            className="flex min-h-9 items-center justify-center rounded-md px-3 py-2 text-xs font-medium text-gray-600 hover:text-gray-900"
          >
            Ver mis fletes
          </Link>
        </nav>
      </header>

      <div className="px-4 pb-8 pt-4 lg:px-0 lg:py-0">
        <form
          className="grid gap-4 lg:grid-cols-2 lg:items-start lg:gap-6"
        onSubmit={(event) => {
          event.preventDefault()

          // Los gastos se escriben por su propio repositorio, y solo los que tienen algo escrito: la
          // fila vacía del formulario se descarta acá, antes de tocar lo guardado.
          const expensesToSave = expenses.filter(hasExpenseContent)

          // Un flete nuevo se anota con una identidad que se genera **una sola vez** por formulario.
          // Si la segunda escritura falla —el almacén lleno, el modo privado—, el flete ya quedó
          // guardado y el formulario sigue a la vista; reintentar con la misma identidad lo
          // actualiza en lugar de dejar un flete duplicado.
          if (trip === null) {
            const id = (createdId.current ??= newId())
            const created = readTrip(event.currentTarget, id, advances, [], fuelLoads)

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
          const edited = readTrip(event.currentTarget, trip.id, advances, trip.expenses, fuelLoads)
          if (!localStorageTripRepository.update(edited)) return

          // Los gastos de este flete se reemplazan por los que quedaron en el formulario; los de los
          // demás fletes y los que no son de ningún viaje no se tocan.
          localStorageExpenseRepository.replaceForTrip(edited.id, expensesToSave)
          navigate('/fletes')
        }}
      >
        {/*
         * En móvil cada bloque es una tarjeta blanca apilada en el orden Datos → Combustible
         * → Abonos → Gastos. En escritorio la grilla es de dos columnas: Datos y Gastos a la
         * izquierda, Combustible y Abonos a la derecha.
         */}
        <div className="grid min-w-0 gap-3 rounded-xl border border-gray-200 bg-white p-4 lg:col-start-1 lg:row-start-1 lg:p-6">
          <TripDataFields
            date={date}
            onDateChange={setDate}
            saved={saved}
            savedWeight={savedWeight}
          />
        </div>

        <div className="min-w-0 rounded-xl border border-gray-200 bg-white p-4 lg:col-start-2 lg:row-start-1 lg:p-6">
          <TripFuel
            savedStartOdometer={trip?.startOdometer ?? null}
            savedEndOdometer={trip?.endOdometer ?? null}
            fuelLoads={fuelLoads}
            onChange={setFuelLoads}
          />
        </div>

        <div className="min-w-0 rounded-xl border border-gray-200 bg-white p-4 lg:col-start-2 lg:row-start-2 lg:p-6">
          <TripAdvances advances={advances} onChange={setAdvances} />
        </div>

        <div className="min-w-0 rounded-xl border border-gray-200 bg-white p-4 lg:col-start-1 lg:row-start-2 lg:p-6">
          <TripExpenses expenses={expenses} onChange={setExpenses} tripDate={date} />
        </div>

          <Button
            type="submit"
            size="large"
            className="h-14 w-full justify-center lg:col-span-2 lg:w-auto lg:justify-self-end"
          >
            Guardar avance
          </Button>
        </form>
      </div>
    </section>
  )
}
