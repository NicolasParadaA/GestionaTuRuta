/** Largo del concepto del abono y de la búsqueda de categoría, con el mismo criterio que los textos del flete. */
export const conceptLimit = 120

/**
 * Topes de largo de los casilleros del flete. Son deliberadamente generosos: cortan el párrafo que
 * se pegó por error y no cortan nada que un chofer escriba de verdad. Una dirección de descarga
 * completa —«Ruta 5 Norte Km 12, Bodega 3, sector industrial, San Bernardo»— entra entera.
 *
 * No hay campos obligatorios ni reglas de «solo letras» o «solo números»: un flete se puede
 * guardar casi vacío, y «ca-24 Asfalto» es un producto real con guion y dígitos.
 */
export const guideLimit = 40
export const textLimit = 120
export const notesLimit = 500
