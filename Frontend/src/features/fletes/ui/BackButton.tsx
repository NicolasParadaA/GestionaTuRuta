import { Button } from 'primereact/button'
import { useNavigate } from 'react-router'

type Props = {
  /** Nombre accesible del botón. */
  label: string
  /** Ruta a la que ir cuando no hay una pantalla anterior dentro de la app. */
  fallback: string
  className?: string
}

/** La posición de la entrada actual en el historial del navegador; 0 cuando es la primera. */
const historyIndex = (): number => {
  const state = window.history.state as { idx?: unknown } | null
  return typeof state?.idx === 'number' ? state.idx : 0
}

/**
 * Flecha de «volver atrás» construida con el `Button` nativo de PrimeReact.
 *
 * Retrocede una entrada en el historial del router (`navigate(-1)`) para que la flecha vuelva a
 * la pantalla de la que se venía, no a una ruta fija. Si la pantalla actual es la primera entrada
 * del historial (se abrió la URL directo, en una pestaña nueva o tras un guardado que reemplazó la
 * entrada), no hay página anterior adentro de la app y se reemplaza la entrada actual con la ruta
 * de respaldo de cada pantalla: así esa pantalla tampoco puede retroceder al formulario de origen.
 */
export function BackButton({ label, fallback, className }: Props) {
  const navigate = useNavigate()

  return (
    <Button
      type="button"
      icon="pi pi-arrow-left"
      aria-label={label}
      text
      onClick={() => {
        if (historyIndex() > 0) navigate(-1)
        else navigate(fallback, { replace: true })
      }}
      className={className}
    />
  )
}
