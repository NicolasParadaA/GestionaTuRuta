import { useState } from 'react'
import { Button } from 'primereact/button'
import type { Advance } from '../domain/advance'
import { ConfirmDialog } from './ConfirmDialog'
import { newAdvance } from './formDrafts'
import { TripAdvanceRow } from './TripAdvanceRow'

/**
 * El bloque de abonos del flete (A1, A2): la plata que la empresa entregó para este viaje,
 * anotada dentro del mismo formulario que el resto de los datos.
 *
 * Cada abono es un `fieldset` con su propio `legend` —«Abono 1», «Abono 2»…— porque los tres
 * datos se llaman igual en todos: sin el grupo, «Fecha del abono» nombraría a la vez al primero y
 * al segundo, y quien busca el control por su nombre accesible —una prueba, un lector de pantalla
 * con navegación por grupos— no sabría de cuál se trata.
 *
 * Los campos de texto son `InputText` de PrimeReact con valores iniciales no controlados, como los
 * del flete: lo que el chofer escribe queda en el campo. Por eso el monto se lee con `parseDecimal`
 * en cada tecla y nunca se vuelve a formatear mientras se escribe: reformatear «1500» a «1.500» a
 * media palabra convierte la siguiente tecla en otro número.
 *
 * Eliminar un abono (A5, A6) pide confirmación en el `Dialog` de PrimeReact (`ConfirmDialog`): el
 * abono solo sale de la lista cuando se confirma, y cancelar no toca nada, así que el abono que se
 * estaba mirando sigue ahí con sus tres datos.
 */

type Props = {
  advances: readonly Advance[]
  onChange: (advances: Advance[]) => void
}

export function TripAdvances({ advances, onChange }: Props) {
  /** Reemplaza la fila que tiene esa identidad y deja las demás como están. */
  const replaceRow = (replaced: Advance) => {
    onChange(advances.map((advance) => (advance.id === replaced.id ? replaced : advance)))
  }

  /** El abono cuya eliminación está a la espera de confirmación; `null` cuando no hay ninguna. */
  const [deletingId, setDeletingId] = useState<string | null>(null)

  /** La posición que el chofer ve en el rótulo del grupo: el del `legend`, «Abono 2» y no un id. */
  const deletingPosition = advances.findIndex((advance) => advance.id === deletingId) + 1

  /** Confirmación aceptada: sale de la lista ese abono y solo ese. */
  const confirmDelete = () => {
    onChange(advances.filter((advance) => advance.id !== deletingId))
    setDeletingId(null)
  }

  return (
    <div className="grid gap-md-3">
      <h2 className="text-title-medium text-on-surface">Abonos</h2>
      <p className="text-body-medium text-on-surface-variant">
        La plata que la empresa te dio para este viaje. Los depósitos se realizan fuera de la
        aplicación. Aquí solo se anotan.
      </p>

      {advances.map((advance, index) => (
        <TripAdvanceRow
          key={advance.id}
          advance={advance}
          position={index + 1}
          onChange={replaceRow}
          onDelete={setDeletingId}
        />
      ))}

      {/*
       * `type="button"` no es decorativo: este botón vive dentro del formulario del flete y, sin él,
       * el navegador lo tomaría como el botón de envío y agregar un abono guardaría el flete.
       */}
      <Button
        type="button"
        outlined
        onClick={() => onChange([...advances, newAdvance()])}
        className="min-h-12 w-full gap-md-2 text-(--blue-600) hover:text-(--blue-700)"
      >
        <i aria-hidden="true" className="pi pi-plus-circle text-xl" />
        Agregar otro abono
      </Button>

      <ConfirmDialog
        open={deletingId !== null}
        title={`¿Eliminar Abono ${deletingPosition}?`}
        description="Se quita solo de este flete. Los demás abonos y los datos del viaje quedan como están."
        confirmLabel="Sí, eliminar abono"
        onConfirm={confirmDelete}
        onCancel={() => setDeletingId(null)}
      />
    </div>
  )
}
