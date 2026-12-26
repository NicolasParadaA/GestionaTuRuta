import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

/**
 * Une clases condicionales (`clsx`) y resuelve los conflictos de Tailwind
 * (`tailwind-merge`): la última clase del mismo grupo gana. Se usa para
 * alternar el color del saldo según su signo.
 */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs))
}
