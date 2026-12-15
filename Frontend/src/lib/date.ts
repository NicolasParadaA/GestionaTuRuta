/** La fecha guardada es `YYYY-MM-DD`; el sufijo `T00:00:00` la lee como hora local, sin correr el día. */
const dateFormat = new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'long', year: 'numeric' })

/** Una fecha como «14 de mayo de 2026», o `''` si el valor guardado no es una fecha legible. */
export function formatDate(date: string): string {
  const parsed = new Date(`${date}T00:00:00`)
  return Number.isNaN(parsed.getTime()) ? '' : dateFormat.format(parsed)
}
