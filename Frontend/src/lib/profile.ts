import { formatMonthYear } from './date'

/**
 * Identidad del conductor tal como la consumen las pantallas.
 *
 * Los dos datos son opcionales porque todavía no hay usuarios registrados: el día que existan se
 * cargan en un `Profile` real y los selectores de este módulo lo muestran sin tocar sus pantallas.
 */
export type Profile = {
  fullName: string | null
  truckPlate: string | null
}

/** Nombre visible mientras no exista un usuario registrado. */
export const placeholderFullName = 'Conductor'

/** Patente visible mientras no exista un camión registrado. */
export const placeholderTruckPlate = 'Sin patente'

/** Perfil vacío con los placeholders que se muestran hoy. */
export const placeholderProfile: Profile = {
  fullName: null,
  truckPlate: null,
}

/**
 * Perfil activo mientras la aplicación no tenga usuarios: solo placeholders.
 *
 * Los selectores reciben un `Profile` (con este por defecto) para que el día que haya datos reales
 * alcance con pasar el perfil cargado sin reescribir ningún texto.
 */
export const currentProfile: Profile = placeholderProfile

/** El nombre visible, o «Conductor» cuando el perfil no trae uno. */
export function fullNameOf(profile: Profile = currentProfile): string {
  const name = profile.fullName?.trim() ?? ''
  return name === '' ? placeholderFullName : name
}

/** La patente visible, o «Sin patente» cuando el perfil no trae una. */
export function truckPlateOf(profile: Profile = currentProfile): string {
  const plate = profile.truckPlate?.trim() ?? ''
  return plate === '' ? placeholderTruckPlate : plate
}

/** Saludo de Inicio: «Hola, Conductor». */
export function greetingOf(profile: Profile = currentProfile): string {
  return `Hola, ${fullNameOf(profile)}`
}

/** Línea de identidad y período local: «Camión Sin patente · Diciembre 2026». */
export function truckPeriodLineOf(
  profile: Profile = currentProfile,
  date: Date = new Date(),
): string {
  const period = formatMonthYear(date)
  const truck = `Camión ${truckPlateOf(profile)}`
  return period === '' ? truck : `${truck} · ${period}`
}

/** Meta de la barra superior: «Conductor · Sin patente». */
export function topBarMetaOf(profile: Profile = currentProfile): string {
  return `${fullNameOf(profile)} · ${truckPlateOf(profile)}`
}
