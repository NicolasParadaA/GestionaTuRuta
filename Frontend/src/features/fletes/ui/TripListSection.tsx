import { cloneElement, useMemo, useState, type ReactNode } from 'react'
import { Divider } from 'primereact/divider'
import { Paginator } from 'primereact/paginator'
import type { Trip } from '../domain/trip'
import {
  TRIP_LIST_PAGE_SIZE,
  tripListPageClamped,
  tripListPageOf,
} from '../domain/tripListPagination'
import type { TripFilter } from '../domain/tripStatus'

/** Al cambiar de página, la lista vuelve arriba para mostrar el inicio de la nueva página. */
const scrollPageToTop = () => {
  const reduceMotion =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' })
}

type Props = {
  sectionKey: 'unfinished' | 'finished'
  title: string
  dated: readonly Trip[]
  undated: readonly Trip[]
  filter: TripFilter
  renderRow: (trip: Trip) => ReactNode
}

/**
 * Una sección de «Mis fletes» («Sin terminar» o «Terminados»): encabezado accesible, `Divider`
 * de PrimeReact, como máximo 4 cards por página y su propio Paginator. El estado de página vive
 * aquí, por sección: el filtro lo reinicia a la primera página y una reducción de la cantidad lo
 * ajusta a la última página válida. Los fletes sin fecha comparten el cupo de la página y siguen
 * agrupados al final bajo «Fecha por completar».
 */
export function TripListSection({
  sectionKey,
  title,
  dated,
  undated,
  filter,
  renderRow,
}: Props) {
  const total = dated.length + undated.length
  const [pageState, setPageState] = useState<{ filter: TripFilter; page: number }>({
    filter,
    page: 0,
  })
  const filterChanged = pageState.filter !== filter
  const requestedPage = filterChanged ? 0 : pageState.page
  const safePage = tripListPageClamped(requestedPage, total)
  if (filterChanged || safePage !== pageState.page) {
    setPageState({ filter, page: safePage })
  }

  const page = useMemo(
    () => tripListPageOf({ dated, undated }, safePage),
    [dated, undated, safePage],
  )

  // El corte depende de la cantidad, no de la altura: abrir un acordeón no cambia
  // de columna los demás fletes. En móvil las dos pilas se leen una debajo de otra.
  const renderList = (trips: readonly Trip[], labelledBy?: string) => {
    const split = Math.ceil(trips.length / 2)
    return (
      <div
        role="list"
        aria-labelledby={labelledBy}
        className="mt-2 grid items-start gap-3 lg:mt-3 lg:grid-cols-2 lg:gap-4"
      >
        <div className="flex min-w-0 flex-col gap-3 lg:gap-4">
          {trips.slice(0, split).map(renderRow)}
        </div>
        {split < trips.length && (
          <div className="flex min-w-0 flex-col gap-3 lg:gap-4">
            {trips.slice(split).map(renderRow)}
          </div>
        )}
      </div>
    )
  }

  const titleId = `trip-list-${sectionKey}-title`
  const undatedTitleId = `trip-list-${sectionKey}-undated-title`

  return (
    <section aria-labelledby={titleId}>
      <h2 id={titleId} className="text-base font-semibold text-gray-900">
        {title}
      </h2>
      <Divider className="my-1 px-0 py-2" />

      {page.dated.length > 0 && renderList(page.dated)}

      {page.undated.length > 0 && (
        <div className={page.dated.length > 0 ? 'mt-4 lg:mt-6' : 'mt-2 lg:mt-3'}>
          <h3 id={undatedTitleId} className="text-base font-semibold text-gray-900">
            Fecha por completar
          </h3>
          {renderList(page.undated, undatedTitleId)}
        </div>
      )}

      {page.pageCount > 1 && (
        <Paginator
          totalRecords={total}
          rows={TRIP_LIST_PAGE_SIZE}
          first={page.page * TRIP_LIST_PAGE_SIZE}
          onPageChange={(event) => {
            setPageState({ filter, page: event.page })
            scrollPageToTop()
          }}
          role="group"
          aria-label={`Paginación de ${title}`}
          className="mt-4"
          template={{
            layout: 'FirstPageLink PrevPageLink PageLinks NextPageLink LastPageLink',
            FirstPageLink: (options) =>
              cloneElement(options.element, { 'aria-label': 'Primera página' }),
            PrevPageLink: (options) =>
              cloneElement(options.element, { 'aria-label': 'Página anterior' }),
            PageLinks: (options) =>
              cloneElement(options.element, {
                'aria-label': `Página ${options.page + 1}`,
              }),
            NextPageLink: (options) =>
              cloneElement(options.element, { 'aria-label': 'Página siguiente' }),
            LastPageLink: (options) =>
              cloneElement(options.element, { 'aria-label': 'Última página' }),
          }}
        />
      )}
    </section>
  )
}
