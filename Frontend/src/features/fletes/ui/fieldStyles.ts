/**
 * Estilo de una casilla con el rótulo flotando sobre el borde, tal como la dibuja el artboard MD3.
 *
 * Vive en su propio módulo porque lo comparten dos bloques del mismo formulario: los nueve datos
 * del flete y los tres datos de cada abono. Copiar estas tres cadenas de clases en los dos lados
 * las dejaría libres de separarse en cuanto alguien toque una.
 */

/** Casilla: el rótulo flota sobre el borde, como en el artboard. */
export const fieldWrapper = 'relative grid min-w-0'

export const fieldLabel =
  'absolute -top-md-2 left-md-3 bg-surface-container-lowest px-md-1 text-label-medium text-on-surface-variant'

export const fieldControl =
  'min-h-md-12 w-full min-w-0 rounded-xs border border-outline bg-surface-container-lowest px-md-4 pt-5 pb-md-2 text-body-large text-on-surface placeholder:text-outline focus-visible:border-primary'
