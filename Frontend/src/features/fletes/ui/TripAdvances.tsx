import { useState } from 'react'
import { Button } from 'primereact/button'
import type { Advance } from '../domain/advance'
import { ConfirmDialog } from '../../../shared/ui/ConfirmDialog'
import { newAdvance } from './formDrafts'
import { TripAdvanceRow } from './TripAdvanceRow'
import { useIsDesktop } from './tripFormLayout'

/**
 * El bloque de abonos del flete (A1, A2): la plata que la empresa entregó para este viaje,
 * anotada dentro del mismo formulario que el resto de los datos.
 *
 * Cada abono es un `fieldset` con su propio `legend` —«Abono 1», «Abono 2»…— porque los tres
 * datos se llaman igual en todos: sin el grupo, «Fecha del abono» nombraría a la vez al primero y
 * al segundo, y quien busca el control por su nombre accesible —una prueba, un lector de pantalla
 * con navegación por grupos— no sabría de cuál se trata.
 *
 * La fecha dentro del flete es de solo lectura: la propia del abono o, si está vacía, la del
 * viaje. En escritorio la fila es condensada y lleva la fecha en el título.
 *
 * Eliminar un abono (A5, A6) pide confirmación en el `Dialog` de PrimeReact (`ConfirmDialog`): el
 * abono solo sale de la lista cuando se confirma, y cancelar no toca nada, así que el abono que se
 * estaba mirando sigue ahí con sus tres datos.
 */

type Props = {
  advances: readonly Advance[]
  onChange: (advances: Advance[]) => void
  /** La fecha del flete, que es la propuesta para los abonos que no tienen fecha propia. */
  tripDate: string
  readOnly?: boolean
}

export function TripAdvances({ advances, onChange, tripDate, readOnly = false }: Props) {
  const isDesktop = useIsDesktop()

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
    <div className="grid gap-3">
      {advances.map((advance, index) => (
        <TripAdvanceRow
          key={advance.id}
          advance={advance}
          tripDate={tripDate}
          position={index + 1}
          onChange={replaceRow}
          onDelete={setDeletingId}
          isDesktop={isDesktop}
          readOnly={readOnly}
        />
      ))}

      {/*
       * `type="button"` no es decorativo: este botón vive dentro del formulario del flete y, sin él,
       * el navegador lo tomaría como el botón de envío y agregar un abono guardaría el flete.
       */}
      <Button
        type="button"
        outlined
        disabled={readOnly}
        onClick={() => onChange([...advances, newAdvance()])}
        className="min-h-12 w-full gap-2 lg:min-h-10"
      >
        <i aria-hidden="true" className="pi pi-plus-circle text-xl" />
        {isDesktop ? 'Agregar abono' : 'Agregar otro abono'}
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
