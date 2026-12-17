# Gestión de rutas

Aplicación web mobile-first para que un camionero registre sus fletes, abonos, gastos y combustible, y consulte el saldo de cada viaje y su rendimiento en km/L. La interfaz está en español de Chile (es-CL) y los montos en pesos chilenos (CLP).

## Estado

Las cinco historias del backlog están implementadas y verificadas:

- **Historias 1–4:** fletes, abonos, gastos del flete, gastos generales y saldo por flete.
- **Historia 5:** odómetros del flete, cargas de combustible, cálculo de km/L, resumen en el editor y en «Mis fletes», mensajes de estado y eliminación de cargas con confirmación.

La suite completa tiene **70 pruebas E2E** en verde, junto con `typecheck`, `lint` y `build` del frontend. La persistencia es local en el navegador (`localStorage`); el prototipo no tiene autenticación, sincronización ni respaldo, y el frontend todavía no consume el backend. El backend expone únicamente `GET /health`.

Los criterios, decisiones y pruebas de cada historia están en [plan.md](plan.md); el alcance general está en [backlog.md](backlog.md).

## Stack

- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS 4 y PrimeReact 10 (Lara Light Blue) con PrimeIcons 7.
- **Backend:** Express 5 y TypeScript estricto; por ahora solo el contrato `GET /health`.
- **Pruebas:** Playwright con Chromium.

## Estructura

```text
Frontend/
  src/app/                 entrada, router, layout y pantalla de inicio
  src/features/fletes/     dominio, datos y UI de fletes, abonos, gastos y combustible
  src/lib/                 utilidades compartidas de fechas, identidad y números
  e2e/                     pruebas end-to-end por historia
Backend/
  src/                     configuración, app Express y arranque
design/                    sistema visual y referencias de diseño
plan.md                    historias, criterios, decisiones y pruebas
backlog.md                 alcance y estado de las historias
PRODUCT.md                 definición del producto
```

## Cómo ejecutar

Requiere Node.js 20 o superior y npm.

### Frontend

```bash
cd Frontend
npm install
npm run dev
```

Para ejecutar las verificaciones:

```bash
cd Frontend
npm run typecheck
npm run lint
npm run build
npm run test:e2e
```

Si es la primera vez que se ejecutan las pruebas, instalar el navegador:

```bash
npx playwright install chromium
```

El arranque de Playwright, los puertos y el uso de un servidor ya en ejecución se explican en [Frontend/e2e/README.md](Frontend/e2e/README.md).

### Backend

```bash
cd Backend
npm install
npm run dev
```

Otros comandos disponibles: `npm run typecheck`, `npm run build`, `npm run db:check` y `npm start`.

La conexión a PostgreSQL (Supabase) se configura con `DATABASE_URL` en `Backend/.env`, que está ignorado por Git. Para comprobar la conexión antes de levantar la API:

```bash
cd Backend
npm run db:check
```

## Documentación

- [plan.md](plan.md): historias, criterios de aceptación, decisiones aprobadas y lista de pruebas.
- [backlog.md](backlog.md): alcance y estado general de las historias.
- [PRODUCT.md](PRODUCT.md): definición del producto.
- [design/system.md](design/system.md): sistema visual y tokens de diseño.
- [Frontend/e2e/README.md](Frontend/e2e/README.md): ejecución de las pruebas E2E.
