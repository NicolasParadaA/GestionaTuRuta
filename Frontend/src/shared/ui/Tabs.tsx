import { useRef, type KeyboardEvent, type ReactNode } from 'react'
import { cn } from '../lib/utils'
import { tabIdAfterKey } from '../lib/tabs'

export type TabItem<T extends string = string> = {
  id: T
  label: string
}

type TabListProps<T extends string> = {
  items: readonly TabItem<T>[]
  activeId: T
  onChange: (id: T) => void
  /** Rótulo accesible del `role="tablist"`. */
  ariaLabel: string
  /** Prefijo estable para relacionar `tab` y `tabpanel` con `aria-controls`/`aria-labelledby`. */
  idPrefix: string
  className?: string
}

type TabPanelProps<T extends string> = {
  idPrefix: string
  id: T
  active: boolean
  children: ReactNode
}

/** Identificador accesible de la pestaña. */
const tabElementId = (idPrefix: string, id: string): string => `${idPrefix}-tab-${id}`

/** Identificador accesible del panel. */
const tabPanelElementId = (idPrefix: string, id: string): string =>
  `${idPrefix}-panel-${id}`

/**
 * Lista de pestañas accesible y reutilizable: roles `tablist`/`tab`, `aria-selected`,
 * `aria-controls`, roving tabindex y navegación horizontal con flechas, Home y End. El foco
 * visible usa un anillo propio para distinguirse de la pestaña activa, que se resalta con fondo
 * azul y texto en negrita.
 */
export function TabList<T extends string>({
  items,
  activeId,
  onChange,
  ariaLabel,
  idPrefix,
  className,
}: TabListProps<T>) {
  const tabRefs = useRef(new Map<T, HTMLButtonElement>())

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, currentId: T) => {
    const nextId = tabIdAfterKey(
      items.map((item) => item.id),
      currentId,
      event.key,
    )
    if (nextId === null) return
    event.preventDefault()
    onChange(nextId)
    tabRefs.current.get(nextId)?.focus()
  }

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      aria-orientation="horizontal"
      className={cn('grid grid-cols-2 gap-2 lg:grid-cols-4', className)}
    >
      {items.map((item) => {
        const active = item.id === activeId
        return (
          <button
            key={item.id}
            ref={(element) => {
              if (element === null) {
                tabRefs.current.delete(item.id)
              } else {
                tabRefs.current.set(item.id, element)
              }
            }}
            type="button"
            role="tab"
            id={tabElementId(idPrefix, item.id)}
            aria-selected={active}
            aria-controls={tabPanelElementId(idPrefix, item.id)}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(item.id)}
            onKeyDown={(event) => handleKeyDown(event, item.id)}
            className={cn(
              'flex min-h-12 min-w-0 items-center justify-center rounded-md border px-2 py-2 text-center text-sm leading-tight transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-offset-2',
              active
                ? 'border-blue-600 bg-blue-600 font-semibold text-white'
                : 'border-gray-300 bg-white font-medium text-gray-700 hover:bg-gray-50',
            )}
          >
            {item.label}
          </button>
        )
      })}
    </div>
  )
}

/**
 * Panel asociado a una pestaña. Los paneles inactivos permanecen montados con el atributo
 * `hidden`, de modo que los inputs no controlados y los borradores conservan sus valores.
 */
export function TabPanel<T extends string>({
  idPrefix,
  id,
  active,
  children,
}: TabPanelProps<T>) {
  return (
    <div
      role="tabpanel"
      id={tabPanelElementId(idPrefix, id)}
      aria-labelledby={tabElementId(idPrefix, id)}
      hidden={!active}
      className="min-w-0"
    >
      {children}
    </div>
  )
}
