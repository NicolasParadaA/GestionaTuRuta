/**
 * La confirmación que pregunta antes de borrar algo de un flete.
 *
 * Es la misma para los abonos y para los gastos: el texto es lo único que cambia. Vive una sola vez
 * para que el día que cambie un rótulo no haya que cambiarlo en dos lugares, y para que las tres
 * salidas —cancelar, Escape y confirmar— estén en un solo sitio.
 *
 * Usa el `Dialog` de shadcn/ui, que es el de Radix: se queda con el foco, atrapa el tabulador y
 * cierra con Escape sin que haya que programarlo. `open` sigue siendo la fuente de verdad —el padre
 * guarda qué registro está a la espera— y este componente traduce ese estado a abrir y cerrar.
 *
 * Hay dos caminos de salida y conviene saberlo antes de tocar nada: el botón Cancelar llama a
 * `onCancel` directamente, mientras que Escape y el clic en el fondo llegan como
 * `onOpenChange(false)` y terminan en el mismo `onCancel`. Toda salida que no sea el botón de
 * confirmar termina ahí, pero no por la misma puerta.
 *
 * Es `Dialog` y no `AlertDialog` a propósito: Radix rotula ese último `role="alertdialog"` y la
 * suite busca `role="dialog"` en cinco aserciones. `DialogTitle` sigue siendo el nombre accesible del
 * diálogo, porque Radix enlaza el contenido con el título por `aria-labelledby`.
 */

import { Button } from '../../../components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../../components/ui/dialog'

type Props = {
  /** `true` mientras hay algo a la espera de confirmación. */
  open: boolean
  /** La pregunta, con el rótulo que el chofer ve en pantalla: «¿Eliminar Gasto 2?». */
  title: string
  /** Qué se lleva y qué no, en una línea. */
  description: string
  /** El texto del botón que sí borra. */
  confirmLabel: string
  /** Confirmación aceptada: el padre borra y cierra. */
  onConfirm: () => void
  /** Cancelación, por el botón, por Escape o por el fondo: el padre no borra nada y cierra. */
  onCancel: () => void
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  onConfirm,
  onCancel,
}: Props) {
  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        // Solo la salida interesa acá: abrir lo decide el padre con `open`, y un cierre —Escape, el
        // clic en el fondo— es una cancelación, nunca una confirmación.
        if (!nextOpen) onCancel()
      }}
    >
      {/* Sin la «X» de shadcn: las dos salidas visibles son Cancelar y el botón que sí borra. */}
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          {/* `type="button"` en los dos: el diálogo no vive dentro del `<form>` —Radix lo dibuja
              en un portal—, pero un botón sin tipo es la clase de detalle que cambia de dueño el
              día que alguien lo mueva. */}
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancelar
          </Button>
          <Button type="button" variant="destructive" onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
