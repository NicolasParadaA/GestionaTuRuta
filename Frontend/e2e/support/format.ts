/** Un monto formateado como lo muestra la aplicación (es-CL). */
export const money = (amount: number): string =>
  `${amount < 0 ? '-' : ''}$${new Intl.NumberFormat('es-CL').format(Math.abs(amount))}`
