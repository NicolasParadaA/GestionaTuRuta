import type { Trip } from './trip'

/**
 * Orden de presentación de «Mis fletes» (P4, CA2): del flete con fecha más reciente al más
 * antiguo.
 *
 * Vive en el dominio y no en la pantalla porque es una regla del cuaderno, no un detalle de
 * esta lista: el chofer anota fletes y espera ver arriba el último que hizo. Por eso la API
 * entrega los fletes en el orden en que se guardaron —el orden del guardado es un asunto del
 * guardado— y el orden de lectura se decide aquí, en una función pura que no muta su entrada ni
 * conoce el almacenamiento.
 *
 * Los fletes sin fecha (`date === ''`) van **al final**, después de todos los fechados, y
 * conservan entre ellos el orden en que se guardaron. Es la posición que fija `plan.md`: un
 * flete sin fecha no tiene lugar en una línea de tiempo, así que no se le inventa uno ni se le
 * presta la fecha de un vecino. Ponerlos al final los deja visibles, que es lo que CA1 pide, y
 * deja el grupo «Fecha por completar» de P5 como un encabezado sobre el tramo final del listado;
 * esa separación visual no se agrega aquí.
 *
 * La comparación es de texto sobre `YYYY-MM-DD`, que ordena igual que el calendario sin pasar
 * por `Date`: no hay zona horaria que pueda correr el día ni fecha inválida que pueda lanzar.
 */

/** Devuelve una lista nueva con los fletes fechados del más reciente al más antiguo, y al final los que no tienen fecha. */
export function sortTripsNewestFirst(trips: readonly Trip[]): Trip[] {
  const dated: Trip[] = []
  const undated: Trip[] = []

  for (const trip of trips) {
    if (trip.date === '') undated.push(trip)
    else dated.push(trip)
  }

  // `sort` es estable: dos fletes con la misma fecha mantienen el orden en que se guardaron.
  dated.sort((left, right) => {
    if (left.date === right.date) return 0
    return left.date < right.date ? 1 : -1
  })

  return [...dated, ...undated]
}

export type TripListGroups = {
  unfinished: Trip[]
  finished: Trip[]
}

/**
 * Agrupa «Mis fletes» en dos secciones: primero los fletes sin terminar y al final los terminados.
 * Dentro de cada grupo aplica el mismo orden por fecha (más reciente primero, sin fecha al final),
 * así un flete terminado nunca queda intercalado entre los que siguen activos.
 */
export function groupTripsForList(trips: readonly Trip[]): TripListGroups {
  const ordered = sortTripsNewestFirst(trips)
  return {
    unfinished: ordered.filter((trip) => !trip.finished),
    finished: ordered.filter((trip) => trip.finished),
  }
}

/** El tramo con fecha y el tramo «Fecha por completar» de una lista ya ordenada. */
export type TripDateSplit = {
  dated: Trip[]
  undated: Trip[]
}

/**
 * Separa una lista de fletes en fechados y sin fecha sin reordenar: conserva el orden recibido
 * dentro de cada tramo. La pantalla ordena una sola vez con `sortTripsNewestFirst`.
 */
export function splitDatedUndated(trips: readonly Trip[]): TripDateSplit {
  const dated: Trip[] = []
  const undated: Trip[] = []

  for (const trip of trips) {
    if (trip.date === '') undated.push(trip)
    else dated.push(trip)
  }

  return { dated, undated }
}

/** Las secciones «Sin terminar» y «Terminados», cada una con su tramo fechado y sin fecha. */
export type TripListSections = {
  unfinished: TripDateSplit
  finished: TripDateSplit
}

/**
 * Agrupa una lista ya ordenada de fletes en las dos secciones de «Mis fletes» y separa cada una en
 * fechados y sin fecha. No reordena: el llamado ordena una sola vez con `sortTripsNewestFirst`.
 */
export function tripListSectionsOf(sortedTrips: readonly Trip[]): TripListSections {
  return {
    unfinished: splitDatedUndated(sortedTrips.filter((trip) => !trip.finished)),
    finished: splitDatedUndated(sortedTrips.filter((trip) => trip.finished)),
  }
}
