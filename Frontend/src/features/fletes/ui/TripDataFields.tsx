import { useLayoutEffect, useRef } from 'react'
import { InputText } from 'primereact/inputtext'
import { InputTextarea } from 'primereact/inputtextarea'
import { formatFreightValueInputWithCaret, freightValuePrompt } from '../domain/freightProfit'
import { guideLimit, notesLimit, textLimit } from './fieldLimits'
import type { TextField } from './tripFormModel'

type Props = {
  date: string
  onDateChange: (date: string) => void
  deliveryDate: string
  onDeliveryDateChange: (date: string) => void
  freightValue: string
  onFreightValueChange: (value: string) => void
  freightError: string | null
  saved: (field: TextField) => string
  weight: string
  onWeightChange: (weight: string) => void
  weightError: string | null
  /** Un flete terminado muestra los campos bloqueados, sin poder editarlos. */
  readOnly?: boolean
}

/** Los datos del flete: fecha de inicio, fecha de entrega, guía, recorrido, producto, toneladas, horas y observaciones. */
export function TripDataFields({
  date,
  onDateChange,
  deliveryDate,
  onDeliveryDateChange,
  freightValue,
  onFreightValueChange,
  freightError,
  saved,
  weight,
  onWeightChange,
  weightError,
  readOnly = false,
}: Props) {
  const pendingFreightCaretRef = useRef<number | null | undefined>(undefined)

  useLayoutEffect(() => {
    const caret = pendingFreightCaretRef.current
    if (caret === undefined) return
    pendingFreightCaretRef.current = undefined
    if (caret === null) return
    const input = document.getElementById('freightValue')
    if (input instanceof HTMLInputElement) input.setSelectionRange(caret, caret)
  }, [freightValue])

  return (
    <div className="grid grid-cols-2 gap-3">
      <div className="grid gap-2">
        <label htmlFor="date" className="text-sm leading-none font-medium text-gray-900">
          Fecha
        </label>
        <InputText
          id="date"
          className="h-12 w-full min-w-0"
          name="date"
          type="date"
          value={date}
          disabled={readOnly}
          onChange={(event) => onDateChange(event.currentTarget.value)}
        />
      </div>

      <div className="grid gap-2">
        <label
          htmlFor="deliveryDate"
          className="text-sm leading-none font-medium text-gray-900"
        >
          Fecha de entrega
        </label>
        <InputText
          id="deliveryDate"
          className="h-12 w-full min-w-0"
          name="deliveryDate"
          type="date"
          value={deliveryDate}
          disabled={readOnly}
          onChange={(event) => onDeliveryDateChange(event.currentTarget.value)}
        />
      </div>

      <div className="col-span-full grid gap-2">
        <label htmlFor="freightValue" className="text-sm leading-none font-medium text-gray-900">
          Valor del flete
        </label>
        <InputText
          id="freightValue"
          className="h-12 w-full min-w-0"
          name="freightValue"
          type="text"
          inputMode="decimal"
          placeholder={freightValuePrompt}
          value={freightValue}
          disabled={readOnly}
          aria-invalid={freightError !== null ? true : undefined}
          aria-describedby={freightError !== null ? 'freight-value-error' : undefined}
          onChange={(event) => {
            const input = event.currentTarget
            const formatted = formatFreightValueInputWithCaret(
              input.value,
              input.selectionStart,
            )
            if (formatted.value !== freightValue) {
              pendingFreightCaretRef.current = formatted.caret
            }
            onFreightValueChange(formatted.value)
          }}
        />
        {freightError !== null && (
          <p id="freight-value-error" role="alert" className="text-xs font-medium text-red-600">
            {freightError}
          </p>
        )}
      </div>

      <div className="grid gap-2">
        <label htmlFor="guide" className="text-sm leading-none font-medium text-gray-900">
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
          disabled={readOnly}
        />
      </div>

      <div className="grid gap-2">
        <label htmlFor="origin" className="text-sm leading-none font-medium text-gray-900">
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
          disabled={readOnly}
        />
      </div>

      <div className="grid gap-2">
        <label htmlFor="destination" className="text-sm leading-none font-medium text-gray-900">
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
          disabled={readOnly}
        />
      </div>

      <div className="grid gap-2">
        <label htmlFor="product" className="text-sm leading-none font-medium text-gray-900">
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
          disabled={readOnly}
        />
      </div>

      <div className="grid gap-2">
        <label htmlFor="weight" className="text-sm leading-none font-medium text-gray-900">
          Toneladas
        </label>
        <InputText
          id="weight"
          className="h-12 w-full min-w-0"
          name="weight"
          type="text"
          inputMode="decimal"
          placeholder="Por completar"
          value={weight}
          disabled={readOnly}
          aria-invalid={weightError !== null ? true : undefined}
          aria-describedby={weightError !== null ? 'weight-error' : undefined}
          onChange={(event) => onWeightChange(event.currentTarget.value)}
        />
        {weightError !== null && (
          <p id="weight-error" role="alert" className="text-xs font-medium text-red-600">
            {weightError}
          </p>
        )}
      </div>

      <div className="grid gap-2">
        <label htmlFor="departure" className="text-sm leading-none font-medium text-gray-900">
          Hora de salida
        </label>
        <InputText
          id="departure"
          className="h-12 w-full min-w-0"
          name="departure"
          type="time"
          defaultValue={saved('departure')}
          disabled={readOnly}
        />
      </div>

      <div className="grid gap-2">
        <label htmlFor="arrival" className="text-sm leading-none font-medium text-gray-900">
          Hora de llegada
        </label>
        <InputText
          id="arrival"
          className="h-12 w-full min-w-0"
          name="arrival"
          type="time"
          defaultValue={saved('arrival')}
          disabled={readOnly}
        />
      </div>

      <div className="col-span-full grid gap-2">
        <label htmlFor="notes" className="text-sm leading-none font-medium text-gray-900">
          Observaciones
        </label>
        <InputTextarea
          id="notes"
          className="field-sizing-content min-h-20 w-full"
          name="notes"
          rows={2}
          maxLength={notesLimit}
          placeholder="Descarga, regreso, próxima carga..."
          defaultValue={saved('notes')}
          disabled={readOnly}
        />
      </div>
    </div>
  )
}
