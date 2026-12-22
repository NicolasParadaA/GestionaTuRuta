# Gestión de rutas

Aplicación web mobile-first para que un camionero registre sus fletes, abonos, gastos y combustible, y consulte el saldo de cada viaje y su rendimiento en km/L. La interfaz está en español de Chile (es-CL) y los montos en pesos chilenos (CLP).

## Estado

El frontend conserva implementadas las cinco historias funcionales del cuaderno de ruta (fletes, abonos, gastos, saldo, combustible y su rediseño Penpot/Stitch). La capa de datos es solo API: fletes, combustible, abonos y gastos se leen y guardan en una API Express 5 con PostgreSQL (Supabase) y Drizzle, e Inicio, edición, «Mis fletes» y «Mis gastos» ya no leen ni escriben datos de negocio en `localStorage`. Los datos viejos que queden en el navegador (`fletes.v1`, `gastos.v1`, `migracion.json` y `fletes-anidados.v1`) se eliminan al iniciar la aplicación: la API es la única fuente.

La suite E2E de Playwright corre contra la API Express y un esquema PostgreSQL de prueba aislado por worker (`gestion_rutas_e2e_w<N>`) que se crea, migra y borra por corrida; no toca los datos reales. La API no tiene autenticación propia: está pensada para un solo dueño/dispositivo y, en producción, se publica únicamente detrás de Caddy con Basic Auth y el backend escuchando en `127.0.0.1` (ver [deploy/README.md](deploy/README.md)).

### Caché y estados de carga

Las lecturas de la API (fletes, gastos y el detalle de un flete) usan TanStack Query con una caché compartida (`Frontend/src/lib/queryClient.ts` y claves en `Frontend/src/features/fletes/data/queries.ts`). Los datos se consideran frescos durante 60 segundos, se conservan en caché 5 minutos sin observadores, no se reintentan automáticamente ni se releen solo al recuperar el foco o reconectar (`staleTime: 60 s`, `gcTime: 5 min`, `retry: false`, `refetchOnReconnect: false`, `refetchOnWindowFocus: false`, `networkMode: 'always'`). Las peticiones usan timeout explícito (20 s lectura, 30 s escritura) y los fallos de carga muestran un estado con «Reintentar» en Inicio, Mis fletes, Mis gastos y el editor, sin reemplazar datos ya cacheados. Volver a Inicio, Mis fletes, Mis gastos o a un flete ya abierto con datos frescos en caché renderiza de inmediato, sin repetir el `GET` ni mostrar un estado de carga; la primera lectura sin caché mantiene los indicadores «Cargando inicio», «Cargando fletes», «Cargando gastos» y «Cargando flete», y un flete inexistente sigue mostrando el aviso «No encontramos ese flete».

Las mutaciones (crear o editar un flete, reemplazar los gastos de un flete y crear, editar o eliminar un gasto) usan `useMutation` y actualizan la caché compartida con la respuesta de la API, así las demás pantallas ven el dato nuevo al navegar sin filas viejas ni parpadeos. Se conservan los estados ocupados/deshabilitados con spinner, el bloqueo de envíos duplicados, el cierre de diálogos solo tras el éxito, los errores visibles con `role="alert"` que mantienen el formulario o diálogo abierto para reintentar, y los reintentos tras un fallo parcial (un alta de flete que ya se creó no se duplica al reintentar sus gastos).

### Fletes terminados

Cada flete guarda un estado `finished` (falso por defecto). En «Mis fletes» la lista se separa en las secciones «Sin terminar» (arriba) y «Terminados» (al final), y dentro de cada una los fletes van por fecha de más reciente a más antigua; cada fila muestra un indicador rojo «Sin terminar» o verde «Terminado». El enlace «Seguir editando» aparece en todos los fletes sin terminar y desaparece en los terminados, que se abren en un editor de solo lectura. El editor permite «Terminar flete» con confirmación y, ya terminado, «Reabrir flete» también con confirmación; ambas acciones actualizan la caché compartida. La API expone `PUT /trips/:id/finished` con `{ finished: boolean }` y mientras el flete está terminado responde `409 Trip is finished` ante cambios en el flete o en sus gastos (incluidos los cambios de gastos desde «Mis gastos», donde además se deshabilitan los controles de gastos de un flete terminado).

Los criterios, decisiones y pruebas de cada historia están en [plan.md](plan.md); el alcance general está en [backlog.md](backlog.md).

## Stack

- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS 4, PrimeReact 10 (Lara Light Blue) con PrimeIcons 7 y TanStack Query 5 para la caché de datos de la API.
- **Backend:** Express 5, TypeScript estricto, PostgreSQL gestionado en Supabase, Drizzle ORM, Zod y `dotenv`.
- **Pruebas:** Playwright con Chromium para E2E, `tsx --test` para dominio del frontend e integración backend contra PostgreSQL de prueba.

## Estructura

```text
Frontend/
  src/app/                 entrada, router, layout y pantalla de inicio
  src/features/fletes/     dominio, datos y UI de fletes, abonos, gastos y combustible
  src/lib/                 utilidades compartidas de fechas, identidad, números y limpieza de datos viejos del navegador
  e2e/                     pruebas end-to-end por funcionalidad + support/ compartido
  tests/unit/              pruebas unitarias de dominio puro
Backend/
  src/                     configuración, app Express, arranque y scripts de base/API
  src/features/fletes/     esquema Drizzle, validación Zod, repositorios y rutas HTTP de fletes y gastos
  drizzle/                 migraciones y metadatos de Drizzle
  tests/                   pruebas de integración contra PostgreSQL
design/                    sistema visual y referencias de diseño
plan.md                    historias, criterios, decisiones y pruebas
backlog.md                 alcance y estado de las historias
PRODUCT.md                 definición del producto
```

## Cómo ejecutar

Requiere Node.js 22.22.0 o superior y npm (versión fijada en `engines` de Backend y Frontend; CI usa Node 22).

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
npm run test:unit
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

Otros comandos disponibles: `npm run typecheck`, `npm run build`, `npm run db:migrate`, `npm run db:check`, `npm test`, `npm run e2e:server`, `npm run e2e:drop` y `npm start`. En producción (`NODE_ENV=production`) `DATABASE_URL` debe incluir `sslmode=verify-full` (se rechaza `require`); el pool y los timeouts tienen valores acotados con overrides `DB_*` documentados en `deploy/backend.env.example`. Para Supabase, define además `DB_SSL_CA_PATH` apuntando a su CA pública (`prod-ca-2021.crt`). El servidor maneja `SIGTERM`/`SIGINT` con drenaje y cierre de conexiones, y `npm run db:migrate` aplica las migraciones Drizzle de forma idempotente, ejecutando `CREATE INDEX CONCURRENTLY` fuera de transacción para no bloquear escrituras (usar conexión directa/sesión, no el pooler de transacciones, y hacer backup antes en producción).

La conexión a PostgreSQL (Supabase) se configura con `DATABASE_URL` en `Backend/.env`, que está ignorado por Git; `.env.example` muestra los nombres de variables sin secretos. Para comprobar la conexión antes de levantar la API:

```bash
cd Backend
npm run db:check
```

La API expone `GET /health` (liveness), `GET /ready` (consulta PostgreSQL con timeout), `GET /trips`, `GET /trips/:id`, `POST /trips` (idempotente: mismo contenido con el mismo id devuelve `200`, contenido distinto `409`), `PUT /trips/:id`, `PUT /trips/:id/finished`, `PUT /trips/:tripId/expenses` (`404` si el flete no existe), `GET /expenses` y `PUT /expenses`. El JSON entrante tiene límite de `100kb` y los errores de cuerpo devuelven `400/413/415` con el sobre `{"error":{"message":"..."}}`; las respuestas incluyen `X-Request-Id`, `X-Content-Type-Options: nosniff` y `Cache-Control: no-store`, y los errores no controlados se registran como JSON con campos permitidos (sin PII ni SQL). Las pruebas backend (`npm test`) usan esquemas temporales propios y no modifican los datos reales.

### Despliegue

La guía de producción está en [deploy/README.md](deploy/README.md), con artefactos en `deploy/`: `Caddyfile` (HTTPS automático, Basic Auth, CSP/cabeceras, caché y proxy a `127.0.0.1:3000`), unidad `systemd`, plantillas `backend.env.example`/`caddy.env.example` y runbook de migraciones, backup/restore, logs y rollback. El flujo de CI está en [`.github/workflows/ci.yml`](.github/workflows/ci.yml). La app es para un solo conductor: no hay paginación en la API y conviene revisar agregados/paginación si el volumen supera aproximadamente 500 fletes o 2.000 gastos, o si una pantalla tarda más de 100 ms en renderizar; el rate limiting se deja al borde/red privada (Caddy/WAF o VPN), no dentro de Express. No se agregan dependencias como axios, un limitador en Express ni axe/otros navegadores: las pruebas existentes cubren ARIA, objetivos de 48 px y el flujo completo en Chromium.

## Documentación

- [plan.md](plan.md): historias, criterios de aceptación, decisiones aprobadas y lista de pruebas.
- [backlog.md](backlog.md): alcance y estado general de las historias.
- [PRODUCT.md](PRODUCT.md): definición del producto.
- [design/system.md](design/system.md): sistema visual y tokens de diseño.
- [Frontend/e2e/README.md](Frontend/e2e/README.md): ejecución de las pruebas E2E.
- [deploy/README.md](deploy/README.md): despliegue en OCI con Caddy, systemd, migraciones, backups y observabilidad.
