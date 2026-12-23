# Gestión de rutas

Aplicación web mobile-first para que un camionero registre sus fletes, abonos, gastos y combustible, y consulte el saldo de cada viaje y su rendimiento en km/L. La interfaz está en español de Chile (es-CL) y los montos se muestran en pesos chilenos (CLP).

## Qué hace

- **Fletes:** alta y edición progresiva (se puede guardar un flete incompleto y completarlo después), con estado terminado.
- **Papelera:** eliminar un flete lo guarda 30 días junto con sus gastos, cargas de combustible y abonos; se puede restaurar o borrar definitivamente, y los fletes con 30 días se purgan automáticamente.
- **Abonos:** pagos parciales de un flete, con fecha, monto y concepto opcionales.
- **Gastos:** gastos por flete y gastos generales, con categorías, resumen mensual y lista de movimientos.
- **Combustible:** cargas con litros y kilómetros para calcular el rendimiento en km/L.
- **Saldo:** abonos, gastos y saldo de cada flete.
- **«Terminar flete»:** los fletes se agrupan en «Sin terminar» y «Terminados»; un flete terminado se abre en solo lectura y protege sus datos y gastos hasta reabrirlo.
- **Caché y datos solo por API:** las pantallas leen y escriben contra la API con TanStack Query; los datos antiguos de `localStorage` se eliminan al iniciar.
- **Acceso propio:** login y sesión gestionados por la aplicación (sin Basic Auth en el borde), pensados para un único conductor/dispositivo.
- **Inicio y sesión:** Inicio saluda con el usuario autenticado («Hola, {username}») sin placeholders de camión ni patente; «Cerrar sesión» aparece solo en Inicio y pide confirmación.

## Inicio rápido (desarrollo local)

Requisitos: **Node.js >= 22.22.0** y npm (versión fijada en `engines` de `Backend` y `Frontend`; CI usa Node 22). Necesitas una base **PostgreSQL** (local o Supabase) y configurar las variables de entorno del backend.

La plantilla documentada de variables es [`deploy/backend.env.example`](deploy/backend.env.example): muestra todos los nombres y placeholders sin secretos reales. `Backend/.env` es privado, está ignorado por Git y no se comparte ni se commitea.

### Backend

```bash
cd Backend
npm install
```

Crea `Backend/.env` con la conexión y la configuración de autenticación. En desarrollo local puedes usar una URL local sin TLS estricto; en producción se exige `sslmode=verify-full` (ver [deploy/README.md](deploy/README.md)). Las tres variables `AUTH_*` son obligatorias también en desarrollo porque la API valida el entorno al arrancar:

```dotenv
NODE_ENV=development
DATABASE_URL=postgresql://USUARIO:CONTRASENA@HOST:5432/BASE
AUTH_USERNAME='<usuario-local>'
AUTH_PASSWORD_HASH='scrypt$<salt_base64url>$<hash_base64url>'
AUTH_SESSION_SECRET='<secreto-aleatorio-de-al-menos-32-caracteres>'
```

Genera el hash de tu contraseña local con el helper del backend (`hashPassword`, scrypt N=16384, r=8, p=1, keylen 64) leyendo la contraseña desde la entrada estándar, para que no quede en el historial ni en la lista de procesos (en bash/WSL/Git Bash):

```bash
cd Backend
npm run build
read -rsp 'Contraseña: ' PW; echo
printf '%s' "$PW" | node --input-type=module -e "import { hashPassword } from './dist/auth/password.js'; let s = ''; for await (const c of process.stdin) s += c; console.log(await hashPassword(s))"
unset PW
openssl rand -base64 48
```

Luego comprueba la conexión, aplica las migraciones y levanta la API:

```bash
cd Backend
npm run db:check
npm run db:migrate
npm run dev
```

La API escucha por defecto en `127.0.0.1:3000` (`HOST` y `PORT` configurables). El servidor de pruebas E2E (`npm run e2e:server`) completa credenciales de prueba conocidas cuando faltan `AUTH_*`; no las uses para desarrollo manual ni en producción.

### Frontend

```bash
cd Frontend
npm install
npm run dev
```

Vite sirve la app y proxea `/trips`, `/expenses` y `/auth` hacia `http://127.0.0.1:3000` (configurable con `API_PROXY_TARGET`). Abre la URL que indique Vite e inicia sesión con el `AUTH_USERNAME` y la contraseña que definiste en `Backend/.env`.

Para verificar el frontend:

```bash
cd Frontend
npm run typecheck
npm run lint
npm run build
npm run test:unit
npm run test:e2e
```

Si es la primera vez que ejecutas las pruebas E2E, instala Chromium: `npx playwright install chromium`. La suite E2E levanta su propio servidor Vite en el puerto 5199 y su propia API en el 3210; los detalles de puertos, workers y datos aislados están en [Frontend/e2e/README.md](Frontend/e2e/README.md).

## Stack

- **Frontend:** React 19, TypeScript, Vite 8, React Router 8, Tailwind CSS 4, PrimeReact 10 (tema Lara Light Blue) con PrimeIcons 7 y TanStack Query 5 para la caché de datos de la API.
- **Backend:** Express 5, TypeScript estricto, PostgreSQL gestionado en Supabase, Drizzle ORM, Zod, `postgres` y `dotenv`.
- **Pruebas:** runner de Node (`tsx --test`) para dominio del frontend e integración del backend, y Playwright con Chromium para E2E.
- **Despliegue:** OCI Ubuntu ARM64 con Docker Compose, Caddy interno y Caddy externo con HTTPS automático (ver [deploy/README.md](deploy/README.md)).

## Estructura del repositorio

```text
Frontend/
  src/app/                 entrada, router, layout, barra superior y pantalla de inicio
  src/features/auth/       cliente de /auth, consultas de sesión, login, puerta de rutas y logout
  src/features/fletes/     dominio, datos y UI de fletes, abonos, gastos y combustible
  src/components/ui/       estados de carga y error compartidos
  src/lib/                 fechas, números, limpieza de datos viejos y queryClient
  e2e/                     pruebas end-to-end por funcionalidad + support/ compartido
  tests/unit/              pruebas unitarias de dominio puro y helpers
Backend/
  src/auth/                configuración, hash scrypt, sesión HMAC, cookies y rutas /auth
  src/app.ts               armado de Express, middleware, rutas y manejo de errores
  src/features/fletes/     esquema Drizzle, validación Zod, repositorios y rutas HTTP
  src/scripts/             migraciones, chequeo de base y servidor E2E
  drizzle/                 migraciones SQL y metadatos de Drizzle
  tests/                   pruebas de integración (auth, fletes, gastos, HTTP, DB) con PostgreSQL
deploy/
  README.md                runbook de producción y operación
  Caddyfile                plantilla para el plan de host/systemd (no es el Caddyfile de producción)
  backend.env.example      plantilla documentada de variables del backend
  caddy.env.example        plantilla de variables de Caddy (dominio)
  gestion-rutas-api.service unidad systemd histórica, no usada por el despliegue actual
design/                    sistema visual y referencias de diseño
.github/workflows/         CI y chequeo de disponibilidad
odd/tasks/                 tareas y specs de trabajo
plan.md                    historias, criterios, decisiones y pruebas
backlog.md                 alcance y estado de las historias
PRODUCT.md                 definición del producto
```

## Arquitectura y flujo de datos

El frontend es una SPA estática que se sirve por separado de la API. **La API es la única fuente de datos de negocio:** fletes, combustible, abonos y gastos se leen y guardan con `fetch` a través de los adaptadores de `Frontend/src/features/fletes/data/`. Al iniciar, la app elimina las claves antiguas de `localStorage` (`fletes.v1`, `gastos.v1`, `migracion.json`, `fletes-anidados.v1`); ninguna pantalla lee ni escribe datos de negocio en el navegador. Los datos viejos que queden no se migran ni se muestran.

La API Express usa Drizzle sobre PostgreSQL. Las lecturas son `GET`; las listas de gastos se reemplazan con `PUT /expenses` y `PUT /trips/:tripId/expenses`; el estado terminado se cambia con `PUT /trips/:id/finished`. Eliminar un flete lo mueve a la papelera con `DELETE /trips/:id`, y desde `GET /trips/trash` se restaura con `POST /trips/:id/restore` o se borra definitivamente con `DELETE /trips/:id/permanent`. Los errores usan el sobre `{"error":{"message":"..."}}` y los cuerpos JSON tienen un límite de `100kb` (`400`/`413`/`415`). Cada respuesta incluye `X-Request-Id`, `X-Content-Type-Options: nosniff` y `Cache-Control: no-store`; los errores no controlados se registran como JSON con campos permitidos (sin PII ni SQL). El servidor maneja `SIGTERM`/`SIGINT` con drenado de peticiones y cierre de conexiones.

### Caché y estados de carga

Las lecturas usan TanStack Query con una caché compartida (`Frontend/src/lib/queryClient.ts` y claves en `Frontend/src/features/fletes/data/queries.ts`). Los datos son frescos durante 60 segundos, se conservan 5 minutos sin observadores, no se reintentan solos y no se releen solo por recuperar el foco de la ventana o reconectar (`staleTime: 60 s`, `gcTime: 5 min`, `retry: false`, `refetchOnReconnect: false`, `refetchOnWindowFocus: false`, `networkMode: 'always'`). Las peticiones tienen timeout explícito (20 s lectura, 30 s escritura) y un fallo de carga muestra un estado con «Reintentar» en Inicio, Mis fletes, Mis gastos y el editor, sin reemplazar datos ya cacheados. Volver a una pantalla o a un flete ya abierto con datos frescos renderiza de inmediato, sin repetir el `GET`; la primera lectura muestra «Cargando inicio», «Cargando fletes», «Cargando gastos» o «Cargando flete», y un flete inexistente muestra «No encontramos ese flete».

Las mutaciones (crear o editar un flete, reemplazar gastos de un flete y crear, editar o eliminar un gasto) usan `useMutation` y actualizan la caché compartida con la respuesta de la API, así las demás pantallas ven el dato nuevo al navegar. Se conservan los estados ocupados/deshabilitados con spinner, el bloqueo de envíos duplicados, el cierre de diálogos solo tras el éxito, los errores visibles con `role="alert"` que mantienen el formulario abierto para reintentar y los reintentos tras un fallo parcial sin duplicar un flete ya creado.

### Fletes terminados

Cada flete guarda un estado `finished` (falso por defecto). En «Mis fletes» la lista se separa en «Sin terminar» (arriba) y «Terminados» (al final), y dentro de cada sección los fletes van por fecha de más reciente a más antigua; cada fila muestra un indicador rojo «Sin terminar» o verde «Terminado». El filtro «Completados» incluye los fletes marcados como terminados aunque les falten datos, y los terminados no se duplican en «En borrador» ni «En ruta». El enlace «Seguir editando» aparece en los fletes sin terminar y desaparece en los terminados, que se abren en un editor de solo lectura. El editor permite «Terminar flete» con confirmación y, ya terminado, «Reabrir flete» también con confirmación; ambas acciones actualizan la caché compartida.

La API expone `PUT /trips/:id/finished` con `{ "finished": boolean }` y, mientras el flete está terminado, responde `409 {"error":{"message":"Trip is finished"}}` ante cambios en el flete o en sus gastos (incluidos los cambios desde «Mis gastos», donde además se deshabilitan los controles de gastos de un flete terminado).

### Papelera y retención de 30 días

Eliminar un flete desde «Mis fletes» pide confirmación y lo mueve a la papelera junto con sus gastos, cargas de combustible y abonos; nada se borra físicamente en ese momento. Las lecturas y escrituras activas (`GET /trips`, `GET /trips/:id`, `PUT /trips/:id`, `PUT /trips/:id/finished`, `PUT /trips/:id/expenses` y `GET /expenses`) ocultan los fletes en papelera y sus gastos, y `POST /trips` con el id de un flete en papelera responde `409` sin resucitarlo. `PUT /expenses` conserva los gastos en papelera y solo reescribe los activos; rechaza con `404 {"error":{"message":"Trip not found"}}` cualquier gasto resultante cuyo `tripId` no sea un flete activo (inexistente o en papelera) y responde `409 {"error":{"message":"Expense id belongs to another trip"}}` si un id entrante coincide con un gasto oculto o en papelera, sin modificar datos en ambos casos.

`GET /trips/trash` lista los fletes eliminados, del más reciente al más antiguo, con `deletedAt` y sus gastos. «Papelera» (`/fletes/papelera`) muestra cada flete con su resumen interno y permite «Restaurar» o «Eliminar definitivamente»; ambas acciones actualizan la caché compartida de «Mis fletes» y «Mis gastos» sin recargar. `POST /trips/:id/restore` reubica los gastos restaurados después de todos los gastos activos conservando su orden relativo y sin colisionar `position`; `GET /expenses` ordena por `position` con desempate estable por `id`. La pantalla indica que los fletes eliminados se guardan 30 días y después se borran definitivamente. Un proceso de purga borra los fletes con `deletedAt <= ahora - 30 días` (con sus gastos y los hijos en cascada) en segundo plano después de que el servidor queda escuchando, sin bloquear el arranque, y cada hora con un temporizador `unref`; usa un try-lock no bloqueante del lock de gastos y omite la pasada si otra transacción lo retiene. Los fallos se registran sin datos sensibles.

### Endpoints de la API

| Método y ruta | Acceso | Comportamiento |
| --- | --- | --- |
| `GET /health` | Público | Liveness: `200 {"status":"ok"}`. |
| `GET /ready` | Público | Readiness: consulta PostgreSQL con timeout; `200 {"status":"ready"}` o `503 {"status":"not ready"}`. |
| `POST /auth/login` | Público | Body `{username, password}`; `200 {"user":{"username":"..."}}` con cookie de sesión; body malformado `400 {"error":{"message":"Invalid credentials payload"}}`; credenciales incorrectas `401 {"error":{"message":"Invalid credentials"}}`. |
| `GET /auth/me` | Público (según cookie) | `200 {"user":{"username":"..."}}` con sesión válida; si no, `401 {"error":{"message":"Not authenticated"}}`. |
| `POST /auth/logout` | Público | `200 {"ok":true}` y limpia la cookie de sesión. |
| `GET /trips` | Sesión | Lista los fletes activos (excluye la papelera). |
| `GET /trips/trash` | Sesión | Lista los fletes en papelera por borrado más reciente, con `deletedAt` y sus gastos. |
| `GET /trips/:id` | Sesión | Devuelve un flete activo o `404 {"error":{"message":"Trip not found"}}`. |
| `POST /trips` | Sesión | Crea un flete; es idempotente: mismo contenido con el mismo `id` devuelve `200`, contenido distinto o id en papelera `409`. |
| `PUT /trips/:id` | Sesión | Actualiza un flete activo; `404` si no existe o está en papelera y `409` si está terminado. |
| `PUT /trips/:id/finished` | Sesión | Cambia `{finished: boolean}` de un flete activo; `409` si intenta editar datos de un flete terminado. |
| `DELETE /trips/:id` | Sesión | Mueve el flete y sus gastos a la papelera; `204` o `404` si no existe o ya está en papelera. |
| `POST /trips/:id/restore` | Sesión | Restaura un flete en papelera con sus datos y reubica sus gastos después de los activos; `200` con el flete o `404`. |
| `DELETE /trips/:id/permanent` | Sesión | Borra definitivamente un flete en papelera; `204`, `404` si falta y `409 {"error":{"message":"Trip is not in trash"}}` si está activo. |
| `PUT /trips/:tripId/expenses` | Sesión | Reemplaza los gastos de un flete activo; `404` si no existe o está en papelera y `409` si está terminado. |
| `GET /expenses` | Sesión | Lista los gastos activos (excluye los de fletes en papelera). |
| `PUT /expenses` | Sesión | Reemplaza los gastos activos (con merge/removidos) y conserva los de la papelera; `404` si un `tripId` resultante no está activo y `409` si un id entrante coincide con un gasto oculto. |

Las rutas `/trips`, `/trips/*`, `/expenses` y `/expenses/*` exigen una cookie de sesión válida; sin ella o con un token manipulado o expirado responden `401 {"error":{"message":"Not authenticated"}}`. `/health`, `/ready` y `/auth/*` quedan públicos.

## Autenticación y sesión

La autenticación la implementa la propia aplicación, no Caddy: no hay Basic Auth ni se reenvía una cabecera `Authorization` a la API. Además, en producción el borde valida la sesión con `forward_auth` contra `/auth/me` antes de proxyear `/trips*` y `/expenses*`, como defensa en profundidad ante un rollback solo del backend.

- **Configuración obligatoria del backend:** `AUTH_USERNAME` (no vacío, máximo 100 caracteres), `AUTH_PASSWORD_HASH` con formato `scrypt$<salt_base64url>$<hash_base64url>` (scrypt N=16384, r=8, p=1, keylen 64) y `AUTH_SESSION_SECRET` de al menos 32 caracteres. La validación del entorno nunca imprime valores de secretos ni hashes.
- **Contraseña y comparación:** `verifyPassword` usa scrypt y comparación en tiempo constante (`timingSafeEqual`); el login ejecuta el mismo trabajo aunque el usuario no exista o la contraseña sea incorrecta.
- **Cookie de sesión:** nombre `gestion_rutas_session`, token stateless firmado con HMAC-SHA256, expiración de 7 días, `HttpOnly; SameSite=Lax; Path=/` y `Secure` cuando `NODE_ENV=production`.
- **Frontend:** la ruta pública `/login` muestra la pantalla «Iniciar sesión» con «Usuario», «Contraseña», botón «Entrar» y el error «Usuario o contraseña incorrectos». Las rutas de la app (`/`, `/fletes`, `/fletes/nuevo`, `/fletes/:tripId/editar`, `/fletes/papelera`, `/gastos`) pasan por `RequireAuth`: mientras consulta `/auth/me` muestra «Cargando sesión»; si no hay sesión redirige a `/login` guardando la ruta original; si ya hay sesión, `/login` redirige a esa ruta o a Inicio. Un `401` de una API protegida devuelve a `/login` con el aviso «Tu sesión expiró. Inicia sesión nuevamente.». Inicio saluda con el `username` de la sesión («Hola, {username}»). El control «Cerrar sesión» aparece únicamente en Inicio (móvil y escritorio), pide confirmación antes de cerrar y, al confirmar, cierra la sesión en la API, limpia la caché de consultas y vuelve a `/login`.
- **Generación de secretos y rotación:** el procedimiento de producción, con `hashPassword`, `openssl rand -base64 48` y la invalidación de sesiones al rotar `AUTH_SESSION_SECRET`, está en [deploy/README.md](deploy/README.md).

## Pruebas

| Suite | Comando | Cobertura actual |
| --- | --- | --- |
| Backend | `cd Backend && npm test` | **170 pruebas** de configuración, entorno, base de datos, HTTP, observabilidad, migraciones, fletes, gastos, papelera y autenticación, contra esquemas temporales de PostgreSQL. |
| Frontend unitario | `cd Frontend && npm run test:unit` | **97 pruebas** de dominio puro y helpers (estados, saldo, rendimiento, resumen mensual, orden, categorías, movimientos, fechas, números, sesión y logout). |
| Frontend E2E | `cd Frontend && npm run test:e2e` | **175 pruebas en 47 archivos de spec** con Playwright/Chromium: login y sesión, logout con confirmación y reintento, saludo dinámico, caché, estados de carga, fletes terminados, papelera y retención, gastos, combustible, abonos, navegación y layouts. |

Las pruebas del backend usan conexiones y esquemas temporales propios y no tocan los datos reales. La suite E2E levanta la API Express y un esquema PostgreSQL aislado por worker (`gestion_rutas_e2e_w<N>`) que se crea, migra y borra por corrida; cada prueba se autentica con el login real (`POST /auth/login`) usando un fixture, sin bypass de producción. La ejecución local, puertos y variables de la suite están en [Frontend/e2e/README.md](Frontend/e2e/README.md).

Verificaciones completas del frontend:

```bash
cd Frontend
npm run typecheck
npm run lint
npm run build
npm run test:unit
npm run test:e2e
```

El CI ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) corre en Node 22 con PostgreSQL 16 local: frontend (typecheck, lint, unitarios y build), backend (typecheck, build, `db:migrate` dos veces para probar idempotencia, `db:check` y `npm test`) y E2E con `PLAYWRIGHT_WORKERS=2`. Usa solo una `DATABASE_URL` local, nunca secretos de Supabase o producción, y sube artefactos de Playwright si el job E2E falla.

## Migraciones

Las migraciones SQL versionadas viven en `Backend/drizzle/` y se aplican con el runner de Drizzle:

```bash
cd Backend
npm run db:migrate
```

El runner es idempotente: aplica solo pendientes, registra lo aplicado en `drizzle.__drizzle_migrations` y ejecuta `CREATE INDEX CONCURRENTLY` fuera de transacción (omite índices válidos y elimina índices inválidos antes de reintentar). La migración `0006_add_trash_deleted_at` agrega `deleted_at` nullable a `trips` y `expenses`; en producción, respalda primero, aplícala con `npm run db:migrate` usando conexión directa o session/direct (puerto 5432, no el transaction pooler 6543) y luego recrea la API. La purga de la papelera corre en segundo plano después del arranque y cada hora con un try-lock no bloqueante. Para comprobar la conectividad antes de levantar la API está `npm run db:check`. El procedimiento de producción y rollback está en [deploy/README.md](deploy/README.md).

## Despliegue en producción

El entorno real corre en una instancia **OCI Ubuntu ARM64** con dominio `gestionaturuta.duckdns.org` y Docker Compose en `/home/ubuntu/gestionaturuta`: una API Express en un contenedor interno (`gestionaturuta-api`, puerto 3000 nunca publicado) y un Caddy interno (`gestionaturuta-caddy`) detrás de un Caddy externo que renueva el certificado HTTPS de Let's Encrypt. La autenticación es la de la app (sin Basic Auth en Caddy), con rate limit en el borde de 60 eventos por minuto por IP y cabeceras CSP/seguridad. Hay backups automáticos diarios con prueba de restauración aislada y un chequeo de disponibilidad cada 10 minutos.

El runbook operativo completo —arquitectura real, secretos y rotación, comandos de Compose, validación y recarga de Caddy, backups y restauración, monitoreo, reinicio y rollback— está en [deploy/README.md](deploy/README.md).

## Documentación

- [deploy/README.md](deploy/README.md): despliegue real en producción, operación, backups, monitoreo y rollback.
- [Frontend/e2e/README.md](Frontend/e2e/README.md): ejecución de las pruebas E2E y convenciones de la suite.
- [design/system.md](design/system.md): sistema visual y tokens de diseño.
- [plan.md](plan.md): historias, criterios de aceptación, decisiones aprobadas y lista de pruebas.
- [backlog.md](backlog.md): alcance y estado general de las historias.
- [PRODUCT.md](PRODUCT.md): definición del producto.
- [odd/tasks/production-review-login.md](odd/tasks/production-review-login.md): specs y evidencia de la revisión de producción y el login propio.
