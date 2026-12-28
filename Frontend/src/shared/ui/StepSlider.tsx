import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react'
import { cn } from '../lib/utils'
import { stepIdAfterKey, stepIndicatorLabelOf, stepPositionOf } from '../lib/steps'

export type StepItem<T extends string = string> = {
  id: T
  label: string
}

type StepSliderProps<T extends string> = {
  items: readonly StepItem<T>[]
  activeId: T
  onChange: (id: T) => void
  /** Rótulo accesible del grupo de pasos. */
  ariaLabel: string
  /** Prefijo estable para relacionar cada paso con su panel. */
  idPrefix: string
  /** Contenido de cada paso; permanece montado aunque no esté activo. */
  renderPanel: (item: StepItem<T>) => ReactNode
  previousLabel?: string
  nextLabel?: string
  className?: string
}

const stepElementId = (idPrefix: string, id: string): string => `${idPrefix}-step-${id}`
const stepPanelId = (idPrefix: string, id: string): string => `${idPrefix}-panel-${id}`

const focusRingClass =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-offset-2'

/**
 * Slider horizontal por pasos accesible y reutilizable. Muestra el indicador «Paso N de M»,
 * controles anterior/siguiente de 48 px, una pista horizontal desplazable con los pasos
 * clicables y una barra de progreso con transición. Todos los paneles permanecen montados para
 * conservar inputs no controlados; los inactivos quedan ocultos con `inert`, `aria-hidden` y
 * altura cero para que no sean alcanzables por teclado.
 *
 * Los controles de paso usan roving tabindex y se navegan con flechas izquierda/derecha (con
 * vuelta circular), `Home` y `End`.
 */
export function StepSlider<T extends string>({
  items,
  activeId,
  onChange,
  ariaLabel,
  idPrefix,
  renderPanel,
  previousLabel = 'Paso anterior',
  nextLabel = 'Paso siguiente',
  className,
}: StepSliderProps<T>) {
  const stepRefs = useRef(new Map<T, HTMLButtonElement>())
  const trackRef = useRef<HTMLDivElement | null>(null)
  const stepIds = items.map((item) => item.id)
  const position = stepPositionOf(stepIds, activeId)
  const activeIndex = Math.max(position.index, 0)

  // Mantiene visible el paso activo en la pista horizontal, tanto al avanzar como al volver.
  useEffect(() => {
    const track = trackRef.current
    const button = stepRefs.current.get(activeId)
    if (track === null || button === undefined) return
    const trackRect = track.getBoundingClientRect()
    const buttonRect = button.getBoundingClientRect()
    const maxScroll = Math.max(0, track.scrollWidth - track.clientWidth)
    const target = Math.min(
      maxScroll,
      Math.max(
        0,
        track.scrollLeft +
          buttonRect.left -
          trackRect.left +
          buttonRect.width / 2 -
          track.clientWidth / 2,
      ),
    )
    const reducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    track.scrollTo({ left: target, behavior: reducedMotion ? 'auto' : 'smooth' })
  }, [activeId, items])

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, currentId: T) => {
    const nextId = stepIdAfterKey(stepIds, currentId, event.key)
    if (nextId === null) return
    event.preventDefault()
    onChange(nextId)
    stepRefs.current.get(nextId)?.focus()
  }

  return (
    <div className={cn('flex min-w-0 flex-col gap-3', className)}>
      <div className="flex items-center justify-between gap-2">
        <p
          role="status"
          aria-live="polite"
          aria-atomic="true"
          className="text-xs font-medium text-gray-500 tabular-nums"
        >
          {stepIndicatorLabelOf(stepIds, activeId)}
        </p>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            aria-label={previousLabel}
            disabled={position.previousId === null}
            onClick={() => {
              if (position.previousId !== null) onChange(position.previousId)
            }}
            className={cn(
              'inline-flex min-h-12 min-w-12 items-center justify-center rounded-md border border-gray-300 bg-white text-gray-700 transition-colors hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50',
              focusRingClass,
            )}
          >
            <i aria-hidden="true" className="pi pi-chevron-left" />
          </button>
          <button
            type="button"
            aria-label={nextLabel}
            disabled={position.nextId === null}
            onClick={() => {
              if (position.nextId !== null) onChange(position.nextId)
            }}
            className={cn(
              'inline-flex min-h-12 min-w-12 items-center justify-center rounded-md border border-gray-300 bg-white text-gray-700 transition-colors hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50',
              focusRingClass,
            )}
          >
            <i aria-hidden="true" className="pi pi-chevron-right" />
          </button>
        </div>
      </div>

      <div
        ref={trackRef}
        role="group"
        aria-label={ariaLabel}
        className="step-slider-track min-w-0 overflow-x-auto overflow-y-hidden"
      >
        <ol className="flex min-w-0 gap-2">
          {items.map((item, index) => {
            const active = item.id === activeId
            return (
              <li key={item.id} className="min-w-0 shrink-0">
                <button
                  ref={(element) => {
                    if (element === null) {
                      stepRefs.current.delete(item.id)
                    } else {
                      stepRefs.current.set(item.id, element)
                    }
                  }}
                  type="button"
                  id={stepElementId(idPrefix, item.id)}
                  aria-current={active ? 'step' : undefined}
                  aria-controls={stepPanelId(idPrefix, item.id)}
                  tabIndex={active ? 0 : -1}
                  onClick={() => onChange(item.id)}
                  onKeyDown={(event) => handleKeyDown(event, item.id)}
                  className={cn(
                    'flex min-h-12 min-w-12 items-center gap-2 rounded-md border px-3 text-left text-sm leading-tight transition-colors',
                    focusRingClass,
                    active
                      ? 'border-blue-600 bg-blue-600 font-semibold text-white'
                      : 'border-gray-300 bg-white font-medium text-gray-700 hover:bg-gray-50',
                  )}
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      'inline-flex min-w-6 items-center justify-center rounded-full px-1 text-xs font-semibold tabular-nums',
                      active ? 'bg-blue-700 text-white' : 'bg-gray-100 text-gray-600',
                    )}
                  >
                    {index + 1}
                  </span>
                  <span>{item.label}</span>
                </button>
              </li>
            )
          })}
        </ol>
      </div>

      <div aria-hidden="true" className="h-1 w-full overflow-hidden rounded-full bg-gray-200">
        <div
          className="h-full rounded-full bg-blue-600 transition-all duration-300"
          style={{
            width: `${position.total === 0 ? 0 : (Math.max(position.position, 1) / position.total) * 100}%`,
          }}
        />
      </div>

      <div className="overflow-hidden">
        <div
          className="flex w-full items-start transition-transform duration-300"
          style={{ transform: `translateX(-${activeIndex * 100}%)` }}
        >
          {items.map((item) => {
            const active = item.id === activeId
            return (
              <div
                key={item.id}
                id={stepPanelId(idPrefix, item.id)}
                role="region"
                aria-labelledby={stepElementId(idPrefix, item.id)}
                aria-hidden={active ? undefined : true}
                inert={active ? undefined : true}
                className={cn(
                  'w-full min-w-0 shrink-0',
                  !active && 'invisible h-0 overflow-hidden',
                )}
              >
                {renderPanel(item)}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
