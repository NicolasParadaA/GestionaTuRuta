import { cloneElement } from 'react'
import type { PaginatorProps } from 'primereact/paginator'

/** Plantilla con las etiquetas accesibles es-CL del paginador de «Movimientos registrados». */
type PaginatorTemplateObject = Extract<NonNullable<PaginatorProps['template']>, object>

export const expenseMovementsPaginatorTemplate: PaginatorTemplateObject = {
  layout: 'FirstPageLink PrevPageLink PageLinks NextPageLink LastPageLink',
  FirstPageLink: (options) =>
    cloneElement(options.element, { 'aria-label': 'Primera página' }),
  PrevPageLink: (options) =>
    cloneElement(options.element, { 'aria-label': 'Página anterior' }),
  PageLinks: (options) =>
    cloneElement(options.element, { 'aria-label': `Página ${options.page + 1}` }),
  NextPageLink: (options) =>
    cloneElement(options.element, { 'aria-label': 'Página siguiente' }),
  LastPageLink: (options) =>
    cloneElement(options.element, { 'aria-label': 'Última página' }),
}

/** Al cambiar de página, la pantalla vuelve al inicio como en «Mis fletes». */
export function scrollExpenseMovementsToTop(): void {
  const reduceMotion =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' })
}
