import { InputText } from 'primereact/inputtext'
import { InputTextarea } from 'primereact/inputtextarea'
import { guideLimit, notesLimit, textLimit } from './fieldLimits'
import type { TextField } from './tripFormModel'

type Props = {
  date: string
  onDateChange: (date: string) => void
  saved: (field: TextField) => string
  savedWeight: string
}

/** Los nueve datos del flete: fecha, guía, recorrido, producto, kilos, horas y observaciones. */
export function TripDataFields({ date, onDateChange, saved, savedWeight }: Props) {
  return (
    <>
      <h2 className="text-base font-semibold text-gray-900">Datos del flete</h2>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-x-3">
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
            onChange={(event) => onDateChange(event.currentTarget.value)}
          />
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
          />
        </div>

        <div className="grid gap-2">
          <label htmlFor="weight" className="text-sm leading-none font-medium text-gray-900">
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
          <label htmlFor="departure" className="text-sm leading-none font-medium text-gray-900">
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
          <label htmlFor="arrival" className="text-sm leading-none font-medium text-gray-900">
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
          <label htmlFor="notes" className="text-sm leading-none font-medium text-gray-900">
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
    </>
  )
}
