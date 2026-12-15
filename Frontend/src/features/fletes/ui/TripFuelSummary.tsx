import { useId } from 'react'
import { formatDecimal } from '../../../lib/number'
import type { FuelSummary } from '../domain/fuelEfficiency'

type Props = {
  summary: FuelSummary
  /** Muestra el km/L cuando se puede calcular; el editor y «Mis fletes» lo piden. */
  showEfficiency?: boolean
}

const WITHOUT_LOADS_MESSAGE = 'no hay registro de cargas'
const INCOMPLETE_LOAD_MESSAGE = 'carga incompleta'

/**
 * El resumen de combustible compartido por el editor y «Mis fletes».
 *
 * Traduce el estado del dominio a los textos aprobados: sin cargas con contenido avisa «no hay
 * registro de cargas»; si el km/L no se puede calcular, o si alguna carga quedó incompleta, avisa
 * «carga incompleta». Cuando el km/L se puede calcular muestra el «Rendimiento» y, si además hay
 * alguna carga incompleta, agrega el aviso.
 *
 * Cada instancia usa su propio id para el rótulo del rendimiento: en «Mis fletes» hay una tarjeta
 * por flete y dos resúmenes en la misma página no pueden compartir el mismo id del DOM.
 */
export function TripFuelSummary({ summary, showEfficiency = false }: Props) {
  const efficiencyLabelId = useId()

  if (summary.status === 'without-loads') {
    return <p className="text-body-small text-on-surface-variant">{WITHOUT_LOADS_MESSAGE}</p>
  }

  if (summary.status === 'incomplete') {
    return <p className="text-body-small text-on-surface-variant">{INCOMPLETE_LOAD_MESSAGE}</p>
  }

  if (!showEfficiency && !summary.hasIncompleteLoads) return null

  return (
    <>
      {showEfficiency && (
        <div className="flex items-baseline justify-between gap-md-3">
          <span id={efficiencyLabelId} className="text-body-small text-on-surface-variant">
            Rendimiento
          </span>
          <output
            aria-labelledby={efficiencyLabelId}
            className="text-title-medium text-on-surface"
          >
            {formatDecimal(summary.efficiency)} km/L
          </output>
        </div>
      )}
      {summary.hasIncompleteLoads && (
        <p className="text-body-small text-on-surface-variant">{INCOMPLETE_LOAD_MESSAGE}</p>
      )}
    </>
  )
}
