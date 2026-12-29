# GestionaTuRuta

Aplicación web mobile-first para camioneros independientes en Chile: registra cada flete, sus gastos, combustible y abonos, y muestra cuánto deja realmente el viaje y el mes.

**Demo en línea:** https://gestionaturuta.duckdns.org/login

## Acceso demo

| | |
| --- | --- |
| Correo | `demo@gestionaturuta.duckdns.org` |
| Contraseña | `RutaDemo-2026-RkB6eTapXHInuuv2GOBbQQ` |

La cuenta demo es un usuario común con permisos para editar sus propios registros, creados con datos ficticios. No contiene información real ni permisos de administración.

## Qué problema resuelve

Cuando los fletes, abonos, peajes, repuestos, combustible y gastos se reparten entre cuadernos y planillas, cuesta saber cuánto dinero lleva cada viaje, cuánto falta cobrar o si el mes realmente deja ganancia.

GestionaTuRuta reúne todo por viaje y lo convierte en saldos, totales y utilidad claros, con una interfaz simple para usar desde el teléfono o el computador.

## Qué incluye

- Registro progresivo de fletes: se pueden guardar incompletos, retomar después y cerrar como terminados.
- Gastos por categoría, resumen mensual y paginación de movimientos.
- Combustible con litros y odómetro para calcular rendimiento.
- Abonos y saldo por flete.
- Utilidad mensual con gastos reales, comisión, rampla, utilidad y gráfico de distribución.
- Papelera con restauración y eliminación diferida de 30 días.
- Cuentas con correo y contraseña, recuperación de acceso y datos separados por usuario.
- Administración de cuentas para el rol administrador, sin acceso a la flota de otros usuarios.
- Interfaz en español de Chile y montos en pesos chilenos (CLP).

## Stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS 4, PrimeReact y TanStack Query.
- **Backend:** Express 5, TypeScript, PostgreSQL, Drizzle ORM y Better Auth.
- **Pruebas y entrega:** Node, Playwright, GitHub Actions, Docker Compose, Caddy y OCI.

## Documentación

- [Desarrollo, API y pruebas](docs/development.md)
- [Despliegue y operación](deploy/README.md)
- [Pruebas E2E](Frontend/e2e/README.md)
- [Sistema de diseño](design/system.md)
