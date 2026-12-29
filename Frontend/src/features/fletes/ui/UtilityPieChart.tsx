import { useId, useState, type KeyboardEvent } from 'react'
import { formatDecimal, formatMoney } from '../../../shared/lib/number'
import { cn } from '../../../shared/lib/utils'
import {
  utilityChartLabels,
  type UtilityChart,
  type UtilityChartSlice,
  type UtilityChartSliceId,
} from '../domain/utilityChart'
import { utilityLabels } from '../domain/utility'
import { utilityPieGeometry, utilityPieLabelsOf } from './utilityPieLabels'

type Props = {
  chart: UtilityChart
}

const sliceStyles: Record<
  UtilityChartSliceId,
  { fill: string; activeFill: string; swatch: string }
> = {
  ramplaRent: { fill: 'fill-blue-600', activeFill: 'fill-blue-600', swatch: 'bg-blue-600' },
  commission: { fill: 'fill-amber-500', activeFill: 'fill-amber-700', swatch: 'bg-amber-500' },
  realExpenses: { fill: 'fill-violet-600', activeFill: 'fill-violet-600', swatch: 'bg-violet-600' },
  utility: { fill: 'fill-emerald-600', activeFill: 'fill-emerald-700', swatch: 'bg-emerald-600' },
}

const CENTER_X = utilityPieGeometry.centerX
const CENTER_Y = utilityPieGeometry.centerY
const RADIUS = utilityPieGeometry.radius

const percentTextOf = (percent: number): string => `${formatDecimal(percent)}%`

/**
 * Relleno del porcentaje según porción y estado (S17/S20): sin halo ni contorno, toda porción
 * seleccionada usa porcentaje blanco en su tono activo oscurecido cuando corresponde (ámbar y
 * verde) para mantener contraste >= 4.5. Las porciones inactivas usan texto oscuro contra su
 * color al 80%, y las etiquetas externas siguen oscuras sobre el fondo blanco.
 */
const labelFillClassOf = (sliceId: string, placement: 'inside' | 'external', active: boolean) => {
  if (placement === 'external') return 'fill-gray-900'
  if (active) return 'fill-white'
  return sliceId === 'realExpenses' ? 'fill-gray-950' : 'fill-gray-900'
}

const sliceLabelOf = (slice: UtilityChartSlice): string =>
  `${slice.label}: ${formatMoney(slice.amount)} (${percentTextOf(slice.percent)} ${utilityChartLabels.percentSuffix})`

const descriptionOf = (total: number, slices: readonly UtilityChartSlice[]): string =>
  `Distribución del valor de fletes por ${formatMoney(total)}: ${slices
    .map((slice) => sliceLabelOf(slice))
    .join('; ')}.`

const pointOf = (angle: number) => {
  const radians = ((angle - 90) * Math.PI) / 180
  return {
    x: CENTER_X + RADIUS * Math.cos(radians),
    y: CENTER_Y + RADIUS * Math.sin(radians),
  }
}

const slicePathOf = (slice: UtilityChartSlice): string => {
  const start = pointOf(slice.startAngle)
  const end = pointOf(slice.endAngle)
  const largeArcFlag = slice.endAngle - slice.startAngle > 180 ? 1 : 0
  return `M ${CENTER_X} ${CENTER_Y} L ${start.x} ${start.y} A ${RADIUS} ${RADIUS} 0 ${largeArcFlag} 1 ${end.x} ${end.y} Z`
}

/**
 * Distribución del valor de fletes del mes (S15): torta SVG propia con los cuatro conceptos que
 * reparten el valor de fletes (arriendo de rampla, comisión, gastos reales y utilidad), sin sumar
 * el bruto como porción. Cada porción se puede recorrer con puntero, foco o toque, y la leyenda de
 * botones nativos de 48 px es el equivalente accesible de teclado y táctil. Los rótulos, montos y
 * porcentajes quedan siempre visibles, y la descripción del SVG enumera el reparto completo para
 * lectores de pantalla. Los porcentajes S16 se dibujan en una capa aria-hidden sin eventos de
 * puntero: dentro de su porción cuando son legibles (>= 8%) y afuera con línea guía cuando son
 * angostas. S17 los simplifica a peso normal, sin halo ni contorno. S20 deja en blanco el
 * porcentaje de cualquier porción seleccionada; ámbar y verde usan un tono activo más oscuro para
 * conservar contraste, mientras las inactivas y las etiquetas externas mantienen texto oscuro.
 * S21 quita el recuadro de foco del SVG: el foco por teclado sigue visible en la porción activa
 * con su borde oscuro. Sin
 * datos muestra el estado vacío; con utilidad negativa muestra una pérdida legible sin torta,
 * conservando el signo exacto y los costos; los demás valores negativos o no finitos quedan como
 * estado inválido.
 */
export function UtilityPieChart({ chart }: Props) {
  const [activeId, setActiveId] = useState<UtilityChartSliceId | null>(null)
  const descriptionId = useId()
  const detailId = useId()

  const activeSlice =
    chart.status === 'ready'
      ? (chart.slices.find((slice) => slice.id === activeId) ?? chart.slices[0] ?? null)
      : null
  const singleSlice =
    chart.status === 'ready' && chart.fullCircle ? (chart.slices[0] ?? null) : null
  const percentageLabels =
    chart.status === 'ready'
      ? utilityPieLabelsOf(
          chart.slices.map((slice) => ({
            id: slice.id,
            text: percentTextOf(slice.percent),
            percent: slice.percent,
            startAngle: slice.startAngle,
            endAngle: slice.endAngle,
          })),
          chart.fullCircle,
        )
      : []

  const shapeClassOf = (slice: UtilityChartSlice): string => {
    const active = activeSlice?.id === slice.id
    return cn(
      active ? sliceStyles[slice.id].activeFill : sliceStyles[slice.id].fill,
      'cursor-pointer stroke-2 outline-none transition-opacity',
      active ? 'stroke-gray-900 opacity-100' : 'stroke-white opacity-80 hover:opacity-100',
    )
  }

  const shapeHandlersOf = (slice: UtilityChartSlice) => ({
    onPointerEnter: () => setActiveId(slice.id),
    onFocus: () => setActiveId(slice.id),
    onClick: () => setActiveId(slice.id),
    onKeyDown: (event: KeyboardEvent<SVGElement>) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault()
        setActiveId(slice.id)
      }
    },
  })

  return (
    <section
      aria-label={utilityChartLabels.title}
      className="flex flex-col gap-4 rounded-md border border-gray-200 bg-white p-4 lg:p-6"
    >
      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-semibold text-gray-900">{utilityChartLabels.title}</h2>
        <p className="text-sm text-gray-600">{utilityChartLabels.subtitle}</p>
      </div>

      {chart.status === 'ready' && activeSlice !== null ? (
        <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:gap-8">
          <svg
            viewBox={utilityPieGeometry.viewBox}
            role="group"
            aria-label={utilityChartLabels.svgLabel}
            aria-describedby={descriptionId}
            className="mx-auto h-auto w-full max-w-xs shrink-0"
          >
            <title>{utilityChartLabels.svgLabel}</title>
            <desc id={descriptionId}>{descriptionOf(chart.total, chart.slices)}</desc>
            {singleSlice !== null ? (
              <circle
                cx={CENTER_X}
                cy={CENTER_Y}
                r={RADIUS}
                role="button"
                tabIndex={0}
                aria-label={sliceLabelOf(singleSlice)}
                aria-pressed={activeSlice.id === singleSlice.id}
                aria-controls={detailId}
                className={shapeClassOf(singleSlice)}
                {...shapeHandlersOf(singleSlice)}
              />
            ) : (
              chart.slices.map((slice) => (
                <path
                  key={slice.id}
                  d={slicePathOf(slice)}
                  role="button"
                  tabIndex={0}
                  aria-label={sliceLabelOf(slice)}
                  aria-pressed={activeSlice.id === slice.id}
                  aria-controls={detailId}
                  className={shapeClassOf(slice)}
                  {...shapeHandlersOf(slice)}
                />
              ))
            )}
            <g aria-hidden="true" className="pointer-events-none select-none">
              {percentageLabels.map((label) => (
                <g key={label.id}>
                  {label.leaderPoints !== null && (
                    <polyline
                      points={label.leaderPoints
                        .map((point) => `${point.x},${point.y}`)
                        .join(' ')}
                      fill="none"
                      className="stroke-gray-700"
                      strokeWidth={1.5}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  )}
                  <text
                    x={label.x}
                    y={label.y}
                    textAnchor={label.textAnchor}
                    dominantBaseline="central"
                    fontSize={utilityPieGeometry.fontSize}
                    fontWeight={400}
                    className={labelFillClassOf(
                      label.id,
                      label.placement,
                      activeSlice.id === label.id,
                    )}
                  >
                    {label.text}
                  </text>
                </g>
              ))}
            </g>
          </svg>

          <div className="flex min-w-0 flex-1 flex-col gap-3">
            <div
              id={detailId}
              role="status"
              aria-label={utilityChartLabels.detail}
              className="flex flex-col gap-1 rounded-md border border-gray-200 bg-gray-50 p-4"
            >
              <p className="text-xs font-medium text-gray-600">{utilityChartLabels.detail}</p>
              <div className="flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className={cn(
                    'h-3 w-3 shrink-0 rounded-full',
                    sliceStyles[activeSlice.id].swatch,
                  )}
                />
                <p className="text-sm font-medium text-gray-900">{activeSlice.label}</p>
              </div>
              <p className="font-mono text-2xl font-bold tracking-tight text-gray-900 tabular-nums">
                {formatMoney(activeSlice.amount)}
              </p>
              <p className="text-sm text-gray-600">
                {percentTextOf(activeSlice.percent)} {utilityChartLabels.percentSuffix}
              </p>
            </div>

            <ul aria-label={utilityChartLabels.legend} className="flex min-w-0 flex-col gap-2">
              {chart.slices.map((slice) => {
                const active = activeSlice.id === slice.id
                return (
                  <li key={slice.id} className="min-w-0">
                    <button
                      type="button"
                      aria-label={sliceLabelOf(slice)}
                      aria-pressed={active}
                      aria-controls={detailId}
                      onPointerEnter={() => setActiveId(slice.id)}
                      onFocus={() => setActiveId(slice.id)}
                      onClick={() => setActiveId(slice.id)}
                      className={cn(
                        'flex min-h-12 w-full min-w-0 items-center gap-3 rounded-md border px-3 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-offset-2',
                        active
                          ? 'border-blue-600 bg-blue-50'
                          : 'border-gray-200 bg-white hover:bg-gray-50',
                      )}
                    >
                      <span
                        aria-hidden="true"
                        className={cn(
                          'h-3 w-3 shrink-0 rounded-full',
                          sliceStyles[slice.id].swatch,
                        )}
                      />
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="text-sm font-medium text-gray-900 wrap-break-word">
                          {slice.label}
                        </span>
                        <span className="text-xs font-medium text-gray-600">
                          {percentTextOf(slice.percent)} {utilityChartLabels.percentSuffix}
                        </span>
                      </span>
                      <span className="shrink-0 font-mono text-sm font-semibold text-gray-900 tabular-nums">
                        {formatMoney(slice.amount)}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </div>
        </div>
      ) : chart.status === 'loss' ? (
        <div
          role="status"
          className="flex flex-col gap-3 rounded-md border border-red-200 bg-red-50 p-4"
        >
          <div className="flex flex-col gap-1">
            <p className="text-sm font-semibold text-red-700">{utilityChartLabels.lossTitle}</p>
            <p className="text-sm text-gray-700">{utilityChartLabels.lossExplanation}</p>
            <p className="text-sm text-gray-600">{utilityChartLabels.lossNote}</p>
          </div>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="flex min-w-0 flex-col gap-1">
              <dt className="text-xs font-medium text-gray-600">
                {utilityLabels.ramplaRentTotal}
              </dt>
              <dd className="font-mono text-sm font-semibold text-gray-900 tabular-nums">
                {formatMoney(chart.costs.ramplaRentTotal)}
              </dd>
            </div>
            <div className="flex min-w-0 flex-col gap-1">
              <dt className="text-xs font-medium text-gray-600">{utilityLabels.commissionTotal}</dt>
              <dd className="font-mono text-sm font-semibold text-gray-900 tabular-nums">
                {formatMoney(chart.costs.commissionTotal)}
              </dd>
            </div>
            <div className="flex min-w-0 flex-col gap-1">
              <dt className="text-xs font-medium text-gray-600">
                {utilityLabels.realExpensesTotal}
              </dt>
              <dd className="font-mono text-sm font-semibold text-gray-900 tabular-nums">
                {formatMoney(chart.costs.realExpensesTotal)}
              </dd>
            </div>
            <div className="flex min-w-0 flex-col gap-1">
              <dt className="text-xs font-medium text-gray-600">{utilityLabels.utility}</dt>
              <dd className="font-mono text-sm font-semibold text-red-700 tabular-nums">
                {formatMoney(chart.utilityTotal)}
              </dd>
            </div>
          </dl>
        </div>
      ) : chart.status === 'empty' ? (
        <p
          role="status"
          className="rounded-md border border-dashed border-gray-300 bg-gray-50 p-4 text-sm text-gray-600"
        >
          {utilityChartLabels.empty}
        </p>
      ) : (
        <p
          role="status"
          className="rounded-md border border-dashed border-gray-300 bg-gray-50 p-4 text-sm text-gray-600"
        >
          {utilityChartLabels.invalid}
        </p>
      )}
    </section>
  )
}
