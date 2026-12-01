import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

/**
 * Une clases condicionales (`clsx`) y resuelve los conflictos de Tailwind
 * (`tailwind-merge`): la última clase del mismo grupo gana. Es el helper que
 * esperan los componentes de shadcn/ui.
 */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs))
}
