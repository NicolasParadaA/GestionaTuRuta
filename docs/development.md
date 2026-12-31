# Gestión de rutas — referencia técnica y de desarrollo

Aplicación web mobile-first para que un camionero registre sus fletes, abonos, gastos y combustible —incluido el comprado a crédito—, y consulte el saldo de cada viaje, su rendimiento en km/L y sus créditos pendientes y pagados. La interfaz está en español de Chile (es-CL) y los montos se muestran en pesos chilenos (CLP).

## Qué hace

- **Fletes:** alta y edición progresiva (se puede guardar un flete incompleto y completarlo después), con estado terminado. El valor del flete se agrupa automáticamente con puntos de miles en CLP mientras se escribe y se guarda como entero crudo. Las toneladas se escriben con coma decimal es-CL (`25,25`); el punto solo separa miles y `25.250` se interpreta como 25.250 toneladas (25.250.000 kg), no como 25,25; el dominio y la API guardan kilos y la pantalla los muestra en toneladas con dos decimales.
- **Papelera:** eliminar un flete lo guarda 30 días junto con sus gastos, cargas de combustible y abonos; se puede restaurar o borrar definitivamente, y los fletes con 30 días se purgan automáticamente.
- **Abonos:** pagos parciales de un flete, con fecha, monto y categoría del catálogo de abonos (Peajes, Repuestos, Alimentación, Pasajes, Combustible (efectivo) y Otros; obligatoria en abonos con contenido); en «Otros» la descripción es obligatoria (1 a 120 caracteres recortados) y los históricos sin categoría muestran el placeholder deshabilitado «Selecciona una categoría».
- **Gastos:** gastos por flete con categorías estáticas (Peajes, Repuestos, Alimentación, Pasajes y Otros), resumen mensual y lista de movimientos. El alta parte con «Selecciona una categoría» deshabilitado y exige una categoría real antes de guardar. En «Otros» la descripción es obligatoria (1 a 120 caracteres recortados) y los históricos vacíos se muestran como «Sin descripción». El check manual «Por revisar» se guarda por gasto (`needsReview`); su único efecto visible fuera de los formularios es una marca ámbar en «Movimientos registrados», no altera totales, filtros, orden, validación ni bloqueos, no convierte una fila vacía en gasto y queda deshabilitado en fletes terminados o gastos protegidos; los históricos se leen como no marcados.
- **Combustible:** cargas con litros, kilómetros, fecha de carga real no futura y número de guía único de 1 a 40 caracteres por flete, para calcular el rendimiento en km/L. Los odómetros inicial, final y de cada carga agrupan miles con puntos es-CL mientras se escribe un entero, conservan el cursor, aceptan valores agrupados pegados y guardan el número crudo; al reabrir o recargar se muestran agrupados, mientras decimales, negativos y texto inválido se conservan tal como se teclearon. El método de pago se elige entre Efectivo, Shell (crédito) o Copec (crédito) desde el placeholder deshabilitado «Selecciona el método de pago» y es obligatorio en cargas con contenido; los históricos sin método se muestran como «Falta especificar» en alertas y filtros.
- **Créditos:** cargas Shell y Copec de fletes activos (incluidos los terminados) en `/creditos`, con total general, desglose Pendiente/Pagado, filtros por estado, búsqueda por guía o flete, paginación de a 4 y confirmación reversible de pago. Las cargas a crédito se excluyen de Mis gastos, saldos, resumen mensual, gráficos de gastos y papelera, y se incluyen en Utilidad.
- **Saldo:** abonos, gastos y saldo de cada flete.
- **«Terminar flete»:** el estado `finished` es la única autoridad de completado; «Mis fletes» (`/fletes`) muestra solo pendientes y «Fletes terminados» (`/fletes/terminados`) solo terminados. Un flete terminado se abre en solo lectura y protege sus datos y gastos hasta reabrirlo.
- **Caché, datos y sin conexión:** las pantallas leen y escriben contra la API con TanStack Query; sin conexión se usan snapshots locales por cuenta en IndexedDB y una cola de cambios pendientes que se sincroniza al volver. El service worker (solo en producción) cachea el shell y los estáticos sin interceptar la API. Los datos antiguos de `localStorage` se eliminan al iniciar.
- **Cuentas y datos propios:** autenticación con Better Auth (correo y contraseña, sesiones en PostgreSQL), sin registro público. Cada persona ve únicamente sus propios fletes, gastos, cargas de combustible, abonos y papelera; las cuentas las administra un administrador desde `/usuarios`, que gestiona cuentas sin ver datos de flota ajenos.
- **Verificación y recuperación por correo:** las cuentas nuevas deben verificar su correo antes de iniciar sesión; la verificación y la recuperación de contraseña se envían por SMTP configurable (si falta SMTP, la API falla de forma segura).
- **Inicio y sesión:** Inicio saluda con el nombre del usuario autenticado («Hola, {name}») sin placeholders de camión ni patente; ofrece accesos a fletes, gastos, créditos (móvil) y utilidad. «Cerrar sesión» aparece solo en Inicio y pide confirmación; si hay cambios pendientes de sincronizar, el cierre se bloquea hasta sincronizarlos o cancelar. La navegación de escritorio muestra «Usuarios» solo para el rol administrador.

## Inicio rápido (desarrollo local)

Requisitos: **Node.js >= 22.22.0** y npm (versión fijada en `engines` de `Backend` y `Frontend`; CI usa Node 22). Necesitas una base **PostgreSQL** (local o Supabase) y configurar las variables de entorno del backend.

La plantilla documentada de variables es [`deploy/backend.env.example`](deploy/backend.env.example): muestra todos los nombres y placeholders sin secretos reales. `Backend/.env` es privado, está ignorado por Git y no se comparte ni se commitea.

### Backend

```bash
cd Backend
npm install
```

Crea `Backend/.env` con la conexión y la configuración de autenticación. En desarrollo local puedes usar una URL local sin TLS estricto; en producción se exige `sslmode=verify-full` (ver [deploy/README.md](deploy/README.md)). `AUTH_SESSION_SECRET` es obligatoria también en desarrollo porque la API valida el entorno al arrancar:

```dotenv
NODE_ENV=development
DATABASE_URL=postgresql://USUARIO:CONTRASENA@HOST:5432/BASE
AUTH_SESSION_SECRET='<secreto-aleatorio-de-al-menos-32-caracteres>'
AUTH_BASE_URL='http://localhost:5173'
```

`AUTH_BASE_URL` es opcional (por defecto `http://localhost:5173`), debe ser una URL `http` o `https` válida y se usa como origen confiable y para armar los enlaces de los correos (`/verificar-correo?token=...` y `/restablecer?token=...`). El SMTP es opcional: si se configura alguna variable `SMTP_*`, `SMTP_HOST` y `SMTP_FROM` son obligatorias, `SMTP_PORT` vale `587` por defecto (rango 1–65535), `SMTP_SECURE` es `false` por defecto (`true`/`1` o `false`/`0`) y `SMTP_USER`/`SMTP_PASS` van juntas o se omiten ambas. Sin SMTP la API arranca, pero `forgot-password` y las acciones de administración que envían correo fallan de forma segura con `503 {"error":{"message":"Email service is not configured"}}`; las variables están documentadas en [`deploy/backend.env.example`](deploy/backend.env.example).

Genera `AUTH_SESSION_SECRET` con `openssl rand -base64 48`. Las antiguas `AUTH_USERNAME` y `AUTH_PASSWORD_HASH` ya no se usan.

Luego comprueba la conexión, aplica las migraciones, crea el primer administrador y levanta la API:

```bash
cd Backend
npm run db:check
npm run db:migrate
read -rsp 'Contraseña inicial: ' PW; echo
printf '%s' "$PW" | npx tsx src/scripts/createAdmin.ts --name 'Administración' --email 'admin@example.com'
unset PW
npm run dev
```

`createAdmin.ts` no tiene alias npm en `Backend/package.json`: se ejecuta con `npx tsx src/scripts/createAdmin.ts`. Acepta `--name/--email/--password`, las variables `ADMIN_NAME/ADMIN_EMAIL/ADMIN_PASSWORD` o la contraseña por entrada estándar (como en el ejemplo) para no dejarla en el historial; crea una cuenta `admin` ya verificada y falla de forma segura si el correo ya existe o los datos son inválidos. Requiere `DATABASE_URL` y `AUTH_SESSION_SECRET` y las tablas de autenticación migradas. Después, el administrador inicia sesión con ese correo y contraseña y crea las demás cuentas desde `/usuarios`. Si existen fletes o gastos anteriores a la propiedad por usuario, el administrador crea o verifica el usuario designado (rol `user`) y desde `Backend`, con las variables de base de datos, ejecuta `npx tsx src/scripts/assignLegacyFleet.ts --email <correo-designado>` para asignarle la flota legacy de forma explícita.

La API escucha por defecto en `127.0.0.1:3000` (`HOST` y `PORT` configurables). El servidor de pruebas E2E (`npm run e2e:server`) usa su propia configuración de autenticación y captura de correo para las pruebas; no lo uses para desarrollo manual ni en producción.

### Frontend

```bash
cd Frontend
npm install
npm run dev
```

Vite sirve la app y proxea `/trips`, `/expenses`, `/auth` y `/admin` hacia `http://127.0.0.1:3000` (configurable con `API_PROXY_TARGET`). Abre la URL que indique Vite e inicia sesión en `/login` con el correo y la contraseña de una cuenta creada con `createAdmin.ts` o desde `/usuarios`; no hay registro público.

Para verificar el frontend:

```bash
cd Frontend
npm run typecheck
npm run lint
npm run build
npm run test:unit
npm run test:e2e
```

Si es la primera vez que ejecutas las pruebas E2E, instala Chromium: `npx playwright install chromium`. La suite E2E levanta su propio servidor Vite y su propia API con datos aislados por worker; cada prueba inicia sesión con el login real por correo y contraseña. Los detalles de puertos, workers y datos aislados están en [Frontend/e2e/README.md](Frontend/e2e/README.md).

## Stack

- **Frontend:** React 19, TypeScript, Vite 8, React Router 8, Tailwind CSS 4, PrimeReact 10 (tema Lara Light Blue) con PrimeIcons 7 y TanStack Query 5 para la caché de datos de la API.
- **Backend:** Express 5, TypeScript estricto, PostgreSQL gestionado en Supabase, Drizzle ORM, Better Auth (sesiones en PostgreSQL), nodemailer para SMTP, Zod, `postgres` y `dotenv`.
- **Pruebas:** runner de Node (`tsx --test`) para dominio del frontend e integración del backend, y Playwright con Chromium para E2E.
- **Despliegue:** OCI Ubuntu ARM64 con Docker Compose, Caddy interno y Caddy externo con HTTPS automático (ver [deploy/README.md](deploy/README.md)).

## Estructura del repositorio

```text
Frontend/
  src/app/                 entrada, router, layout, barra superior y pantalla de inicio
  src/features/auth/       cliente de /auth, consultas de sesión, login, recuperación, verificación, puerta de rutas y logout
  src/features/users/      cliente y pantalla de administración de usuarios (solo admin)
  src/features/fletes/     dominio, datos y UI de fletes, abonos, gastos y combustible
  src/components/ui/       estados de carga y error compartidos
  src/lib/                 fechas, números, limpieza de datos viejos y queryClient
  e2e/                     pruebas end-to-end por funcionalidad + support/ compartido
  tests/unit/              pruebas unitarias de dominio puro y helpers
Backend/
  src/auth/                configuración de Better Auth, correo SMTP, sesión y rutas /auth
  src/app.ts               armado de Express, middleware, rutas y manejo de errores
  src/features/fletes/     esquema Drizzle, validación Zod, repositorios y rutas HTTP
  src/features/users/      API de administración /admin/users y guard de rol admin
  src/scripts/             migraciones, chequeo de base, bootstrap de administrador y servidor E2E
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

El frontend es una SPA estática que se sirve por separado de la API. **La API es la fuente de verdad de los datos de negocio:** en línea, fletes, combustible, abonos, créditos y gastos se leen y guardan con `fetch` a través de los adaptadores de `Frontend/src/features/fletes/data/`. Al iniciar, la app elimina las claves antiguas de `localStorage` (`fletes.v1`, `gastos.v1`, `migracion.json`, `fletes-anidados.v1`) y no las migra ni muestra; el modo sin conexión usa IndexedDB bajo la base `gestion-rutas-offline` con snapshots, cola de salida y conflictos separados por cuenta.

La API Express usa Drizzle sobre PostgreSQL. Las lecturas son `GET`; las listas de gastos se reemplazan con `PUT /expenses` y `PUT /trips/:tripId/expenses`; el estado terminado se cambia con `PUT /trips/:id/finished`; el pago de un crédito se cambia con `PUT /trips/:tripId/fuel-loads/:loadId/credit`. Eliminar un flete lo mueve a la papelera con `DELETE /trips/:id`, y desde `GET /trips/trash` se restaura con `POST /trips/:id/restore` o se borra definitivamente con `DELETE /trips/:id/permanent`. Cada flete y gasto pertenece a su usuario: las rutas filtran por el usuario de la sesión y los registros de otro usuario se comportan como inexistentes (`404`/`409`/listas vacías), incluso para un administrador, que gestiona cuentas pero no obtiene acceso a datos de flota ajenos. Los errores usan el sobre `{"error":{"message":"..."}}` con mensajes de la API en inglés (por ejemplo `Invalid credentials`, `Not authenticated`, `Trip not found`); el frontend traduce los casos conocidos a copias es-CL. Los cuerpos JSON tienen un límite de `100kb` (`400`/`413`/`415`). Cada respuesta incluye `X-Request-Id`, `X-Content-Type-Options: nosniff` y `Cache-Control: no-store`; los errores no controlados se registran como JSON con campos permitidos (sin PII ni SQL). El servidor maneja `SIGTERM`/`SIGINT` con drenado de peticiones y cierre de conexiones.

### Caché y estados de carga

Las lecturas usan TanStack Query con una caché compartida (`Frontend/src/lib/queryClient.ts` y claves en `Frontend/src/features/fletes/data/queries.ts`). Los datos son frescos durante 60 segundos, se conservan 5 minutos sin observadores, no se reintentan solos y no se releen solo por recuperar el foco de la ventana o reconectar (`staleTime: 60 s`, `gcTime: 5 min`, `retry: false`, `refetchOnReconnect: false`, `refetchOnWindowFocus: false`, `networkMode: 'always'`). Las peticiones tienen timeout explícito (20 s lectura, 30 s escritura) y un fallo de carga muestra un estado con «Reintentar» en Inicio, Mis fletes, Mis gastos y el editor, sin reemplazar datos ya cacheados. Volver a una pantalla o a un flete ya abierto con datos frescos renderiza de inmediato, sin repetir el `GET`; la primera lectura muestra «Cargando inicio», «Cargando fletes», «Cargando gastos» o «Cargando flete», y un flete inexistente muestra «No encontramos ese flete».

Las mutaciones (crear o editar un flete, reemplazar gastos de un flete y crear, editar o eliminar un gasto) usan `useMutation` y actualizan la caché compartida con la respuesta de la API, así las demás pantallas ven el dato nuevo al navegar. Se conservan los estados ocupados/deshabilitados con spinner, el bloqueo de envíos duplicados, el cierre de diálogos solo tras el éxito, los errores visibles con `role="alert"` que mantienen el formulario abierto para reintentar y los reintentos tras un fallo parcial sin duplicar un flete ya creado.

### Funcionamiento sin conexión

La app cachea snapshots de fletes, gastos y papelera por cuenta en IndexedDB y registra en una cola local las mutaciones hechas sin conexión o con fallos de conectividad (fletes, gastos, papelera, terminado/reapertura y `credit.paid`). Al recuperar conexión, o al pulsar «Reintentar»/«Sincronizar ahora», la cola se envía en orden; un conflicto con cambios del servidor pausa la cola y abre «Conflicto de sincronización» con las acciones «Reintentar», «Descartar local» y «Recargar servidor». La barra global distingue «Sin conexión a internet» de «Problemas con el servidor de la app», muestra el conteo de cambios pendientes y el estado de sincronización, y los registros pendientes llevan el badge «Pendiente de sincronizar». Cerrar sesión con cambios pendientes abre un diálogo que impide perderlos; un `401` durante la sincronización vuelve a `/login` conservando snapshots, outbox y conflictos. El service worker `/sw.js` solo se registra en producción, cachea el shell estático y deja `/auth`, `/trips`, `/expenses`, `/admin`, `/health` y `/ready` siempre contra la red; por eso las pruebas E2E simulan la pérdida de red con las primitivas de Playwright en lugar de depender del service worker de desarrollo.

### Fletes terminados

Cada flete guarda `finished` (falso por defecto), única autoridad del estado «Completado». El estado unificado se deriva así: con `finished=true` es «Completado» aunque le falten datos; con `finished=false`, si falta origen, destino o producto es «En borrador», y si están presentes es «En ruta». La hora de llegada se conserva como dato editable, pero no completa por sí sola un flete abierto ni reabierto; además, cada fila muestra el indicador rojo «Sin terminar» o verde «Terminado». «Mis fletes» (`/fletes`) aloja solo los pendientes (`finished=false`) con los chips `Todos`, `En borrador` y `En ruta` y el acceso «Ver fletes terminados», que abre «Fletes terminados» (`/fletes/terminados`): una pantalla separada solo para `finished=true` con las mismas tarjetas, orden por fecha, paginación, acordeón y acciones masivas, sin chip «Completados». Dentro de cada pantalla los fletes van por fecha de más reciente a más antigua. El enlace «Seguir editando» aparece en los pendientes y desaparece en los terminados, que se abren en un editor de solo lectura. El botón «Volver atrás» del editor usa `/fletes/terminados` para un flete terminado y `/fletes` para uno pendiente; la pantalla de terminados lo muestra también en escritorio (48 px), retrocede en el historial del router y usa `/fletes` como respaldo cuando se abre directo, mientras que `/fletes` de escritorio lo oculta y en móvil se conserva el volver de la cabecera. Los conteos de Inicio y los subtítulos de cada lista cuentan solo su ámbito: pendientes o terminados.

El editor permite «Terminar flete» con confirmación: valida, guarda los cambios del formulario y luego cambia `finished` en la API sin salir del editor; si el guardado o el término fallan, conserva el diálogo, lo escrito y el estado editable. Ya terminado, «Reabrir flete» pide confirmación, devuelve el flete a `finished=false` y su estado derivado editable en rojo (En ruta o En borrador); ambas acciones actualizan la caché compartida. La API expone `PUT /trips/:id/finished` con `{ "finished": boolean }` y, mientras el flete está terminado, responde `409 {"error":{"message":"Trip is finished"}}` ante cambios en el flete o en sus gastos (incluidos los cambios desde «Mis gastos», donde además se deshabilitan los controles de gastos de un flete terminado).

### Valores por defecto, validaciones y CLP en formularios

- Al crear un gasto o un abono, la categoría arranca en `null` con la opción deshabilitada «Selecciona una categoría» preseleccionada; una carga nueva arranca con método de pago `null` y «Selecciona el método de pago» deshabilitado. Los históricos sin categoría o método conservan ese mismo placeholder al editarse. El placeholder nunca se guarda como valor.
- Un gasto o abono con contenido exige una categoría real y un método de pago real en cada carga con contenido. Las categorías de abono son Peajes, Repuestos, Alimentación, Pasajes, Combustible (efectivo) (`fuel`) y Otros; las de gasto son Peajes, Repuestos, Alimentación, Pasajes y Otros, y conservan `fuel` solo como legado. Al elegir «Otros» en gastos o abonos aparece su campo de descripción obligatoria (1 a 120 caracteres recortados); en las demás categorías el campo no se muestra y se conserva el texto legado. Los errores exactos bloquean el guardado y enfocan el campo: «Selecciona una categoría para el gasto», «Completa la descripción del gasto Otros», «Selecciona una categoría para el abono» y «Completa la descripción del abono Otros». Guardar una carga nueva sin método se rechaza sin perder lo escrito; Terminar se bloquea con «Falta especificar el método de pago de las cargas para terminar el flete.».
- El campo «Valor del flete» agrupa miles CLP mientras se escribe (`1000000` → `1.000.000`) y acepta valores formateados pegados; persiste el entero crudo (`1000000`) y lo vuelve a mostrar agrupado al reabrir o recargar. Los negativos y textos inválidos se conservan tal como se teclearon, mantienen sus mensajes de validación y bloquean el guardado con «Revisa el valor del flete: debe ser un número no negativo.».
- Los campos «Odómetro inicial (km)», «Odómetro final (km)» y «Odómetro carga» agrupan miles con puntos es-CL mientras se escribe un entero (`120000` → `120.000`), conservan el cursor, aceptan valores agrupados pegados y guardan el número crudo (`120000`); al reabrir o recargar se muestran agrupados. Los decimales (`25,25`), negativos (`-100`) y textos inválidos (`abc`) no se reescriben en silencio y el guardado persiste la lectura numérica cruda que corresponda.
- «Toneladas» se edita en toneladas con la regla es-CL: `25,25` son 25,25 toneladas y se guardan como 25.250 kg; el punto solo agrupa miles (`1.234,5` son 1.234,5 toneladas). `25.250` es ambiguo y se lee como 25.250 toneladas (25.250.000 kg), no como 25,25; para decimales conviene usar siempre coma. La UI muestra el peso en toneladas con dos decimales (`25,25 toneladas`).
- En escritorio la fila de carga alinea arriba todas sus celdas (`items-start`) aunque fecha y guía muestren errores, de modo que la etiqueta y el selector de «Método de pago» conservan su alineación con los controles vecinos; los campos mantienen 48 px de alto, el placeholder «Selecciona el método de pago» sigue deshabilitado y el selector queda deshabilitado en fletes terminados. En móvil la fila sigue usable sin desbordamiento horizontal.
- En «Mis fletes», el botón «Ver fletes terminados» comparte la fila de chips en escritorio, alineado a la izquierda, y en móvil envuelve alineado a la izquierda dentro del ancho de la pantalla con objetivo táctil de 48 px.

### Lista «Mis fletes»

«Mis fletes» (`/fletes`) y «Fletes terminados» (`/fletes/terminados`) comparten la misma lista de una sola sección: «Sin terminar» en la primera y «Terminados» en la segunda. Cada pantalla muestra 4 cards por página con su paginador PrimeReact y un `Divider`, reinicia la página al cambiar filtro, ajusta a la última página válida y recuerda por ámbito la última página visitada en la sesión al volver del editor (por ejemplo, con «Volver atrás»). Todas las tarjetas parten contraídas; el detalle se abre o cierra con clic o toque en la tarjeta o con el encabezado nativo del `Accordion` (Enter/Espacio), y un único botón superior de dos fases actúa sobre los fletes del filtro actual de la pantalla y todas sus páginas: muestra chevron a la derecha y «Desplegar todo» con `aria-expanded="false"` si alguno está contraído, o chevron hacia abajo y «Contraer todo» con `aria-expanded="true"` cuando todos están desplegados. El estado expandido vive solo en la pantalla y no se persiste; los enlaces, botones y campos internos conservan su acción sin duplicar el toggle. Los estados vacíos propios son «No hay fletes registrados» (sin ningún flete), «No hay fletes sin terminar» (solo terminados en la pantalla principal) y «No hay fletes terminados».

### Utilidad mensual

«Resumen del mes» encabeza el contenido de Utilidad e integra el selector de mes y los totales por fecha de entrega. La torta distribuye el valor de fletes entre rampla, comisión, gastos reales y utilidad, sin duplicar el bruto. Cada porción muestra su porcentaje con `formatDecimal` en una capa SVG que no intercepta el puntero: dentro de la porción cuando es de al menos 8%, y afuera con una línea guía anclada en la porción cuando es más angosta. Las etiquetas usan texto oscuro con halo blanco opaco, se separan verticalmente por lado y quedan dentro del gráfico en móvil; una sola porción muestra 100% centrado y las porciones en cero se omiten. Al pasar el mouse, enfocar o tocar una porción o su leyenda se muestran el monto y su porcentaje; la leyenda conserva los valores visibles y controles táctiles de 48 px. Un mes vacío o inválido y una utilidad negativa no dibujan torta ni etiquetas; la pérdida conserva el signo y los costos. El detalle por flete y los pendientes/sin fecha mantienen sus reglas.

### Papelera y retención de 30 días

Eliminar un flete desde «Mis fletes» pide confirmación y lo mueve a la papelera junto con sus gastos, cargas de combustible y abonos; nada se borra físicamente en ese momento. Las lecturas y escrituras activas (`GET /trips`, `GET /trips/:id`, `PUT /trips/:id`, `PUT /trips/:id/finished`, `PUT /trips/:id/expenses` y `GET /expenses`) ocultan los fletes en papelera y sus gastos, y `POST /trips` con el id de un flete en papelera responde `409` sin resucitarlo. `PUT /expenses` conserva los gastos en papelera y solo reescribe los activos; rechaza con `404 {"error":{"message":"Trip not found"}}` cualquier gasto resultante cuyo `tripId` no sea un flete activo (inexistente o en papelera) y responde `409 {"error":{"message":"Expense id belongs to another trip"}}` si un id entrante coincide con un gasto oculto o en papelera, sin modificar datos en ambos casos.

`GET /trips/trash` lista los fletes eliminados, del más reciente al más antiguo, con `deletedAt` y sus gastos. «Papelera» (`/fletes/papelera`) muestra cada flete con su resumen interno y permite «Restaurar» o «Eliminar definitivamente»; ambas acciones actualizan la caché compartida de «Mis fletes» y «Mis gastos» sin recargar. `POST /trips/:id/restore` reubica los gastos restaurados después de todos los gastos activos conservando su orden relativo y sin colisionar `position`; `GET /expenses` ordena por `position` con desempate estable por `id`. La pantalla indica que los fletes eliminados se guardan 30 días y después se borran definitivamente. Un proceso de purga borra los fletes con `deletedAt <= ahora - 30 días` (con sus gastos y los hijos en cascada) en segundo plano después de que el servidor queda escuchando, sin bloquear el arranque, y cada hora con un temporizador `unref`; usa un try-lock no bloqueante del lock de gastos y omite la pasada si otra transacción lo retiene. Los fallos se registran sin datos sensibles.

### Endpoints de la API

| Método y ruta | Acceso | Comportamiento |
| --- | --- | --- |
| `GET /health` | Público | Liveness: `200 {"status":"ok"}`. |
| `GET /ready` | Público | Readiness: consulta PostgreSQL con timeout; `200 {"status":"ready"}` o `503 {"status":"not ready"}`. |
| `POST /auth/login` | Público | Body `{email, password}` (contraseña de 1 a 128 caracteres); `200 {"user":{"id","name","email","role","emailVerified"}}` y cookie de sesión en PostgreSQL; body malformado o inválido `400 {"error":{"message":"Invalid credentials payload"}}`; credenciales incorrectas o cuenta inexistente `401 {"error":{"message":"Invalid credentials"}}`; correo sin verificar `403 {"error":{"message":"Email not verified"}}`; cuenta desactivada `403 {"error":{"message":"User is disabled"}}`. |
| `GET /auth/me` | Público (según cookie) | `200 {"user":{...}}` con sesión válida; sin sesión, cookie inválida o cuenta desactivada `401 {"error":{"message":"Not authenticated"}}`. |
| `POST /auth/logout` | Público | `200 {"ok":true}`, revoca solo la sesión actual y limpia la cookie. |
| `POST /auth/forgot-password` | Público | Body `{email}`; `200 {"ok":true}` con respuesta genérica exista o no la cuenta; payload inválido `400 {"error":{"message":"Invalid email payload"}}`; sin SMTP configurado `503 {"error":{"message":"Email service is not configured"}}`. Envía el enlace `/restablecer?token=...`. |
| `POST /auth/reset-password` | Público | Body `{token, password}`; `200 {"ok":true}`; payload inválido `400 {"error":{"message":"Invalid reset payload"}}`; contraseña fuera de 8–128 caracteres `400 {"error":{"message":"Password must be between 8 and 128 characters"}}`; token inválido o expirado `400 {"error":{"message":"Invalid or expired reset token"}}`. El token es de un solo uso y expira; un restablecimiento exitoso revoca las sesiones existentes. |
| `POST /auth/verify-email` | Público | Body `{token}`; `200 {"ok":true}`; token faltante, inválido o expirado `400 {"error":{"message":"Invalid or expired verification token"}}`. |
| `GET /trips` | Sesión | Lista los fletes activos (excluye la papelera). |
| `GET /trips/trash` | Sesión | Lista los fletes en papelera por borrado más reciente, con `deletedAt` y sus gastos. |
| `GET /trips/:id` | Sesión | Devuelve un flete activo o `404 {"error":{"message":"Trip not found"}}`. |
| `POST /trips` | Sesión | Crea un flete; es idempotente: mismo contenido con el mismo `id` devuelve `200`, contenido distinto o id en papelera `409`. Valida fechas de carga reales no futuras, guías de 1 a 40 caracteres únicas por flete, método de pago en cargas con contenido, categoría del catálogo de abonos (`toll`, `parts`, `food`, `fares`, `fuel`, `other`) en abonos con contenido y descripción de 1 a 120 caracteres para abonos `other` (recortada al guardar); los históricos admiten categoría `null`. Un cuerpo inválido responde `400 {"error":{"message":"Invalid trip"}}`. |
| `PUT /trips/:id` | Sesión | Actualiza un flete activo; `404` si no existe o está en papelera y `409` si está terminado. Conserva `creditPaid`/`creditPaidAt` por id de carga y aplica las mismas validaciones de cargas y abonos que `POST /trips`. |
| `PUT /trips/:id/finished` | Sesión | Cambia `{finished: boolean}` de un flete activo; `409` si intenta editar datos de un flete terminado. |
| `PUT /trips/:tripId/fuel-loads/:loadId/credit` | Sesión | Body `{paid, paidAt?}` para una carga Shell/Copec, incluso de un flete terminado; actualiza `creditPaid` y `creditPaidAt` (`paidAt` se guarda o se borra con `null`). `404` si el flete/carga no existe; `409` `FUEL_LOAD_NOT_CREDIT_METHOD` si la carga no es a crédito. |
| `DELETE /trips/:id` | Sesión | Mueve el flete y sus gastos a la papelera; `204` o `404` si no existe o ya está en papelera. |
| `POST /trips/:id/restore` | Sesión | Restaura un flete en papelera con sus datos y reubica sus gastos después de los activos; `200` con el flete o `404`. |
| `DELETE /trips/:id/permanent` | Sesión | Borra definitivamente un flete en papelera; `204`, `404` si falta y `409 {"error":{"message":"Trip is not in trash"}}` si está activo. |
| `PUT /trips/:tripId/expenses` | Sesión | Reemplaza los gastos de un flete activo; `404` si no existe o está en papelera y `409` si está terminado. Valida categorías (`toll`, `parts`, `food`, `fares`, `other` y `fuel` legado) y exige descripción no vacía para `other`; cuerpo inválido `400 {"error":{"message":"Invalid expense"}}`. |
| `GET /expenses` | Sesión | Lista los gastos activos (excluye los de fletes en papelera). |
| `PUT /expenses` | Sesión | Reemplaza los gastos activos (con merge/removidos) y conserva los de la papelera; `404` si un `tripId` resultante no está activo y `409` si un id entrante coincide con un gasto oculto. Aplica las mismas validaciones de categoría y descripción de Otros. |
| `GET /admin/users` | Sesión admin | Lista `{"users":[{"id","name","email","role","emailVerified","disabled","createdAt"}]}` ordenados por `createdAt` descendente y `id` ascendente como desempate. |
| `POST /admin/users` | Sesión admin | Body `{name, email, password}`; `201 {"user":{...}}` y envía correo de verificación; `400 {"error":{"message":"Invalid user payload"}}`; correo duplicado `409 {"error":{"message":"An account with this email already exists"}}`; sin SMTP `503 {"error":{"message":"Email service is not configured"}}`; fallo al enviar el correo `502 {"error":{"message":"Could not send verification email"}}` (elimina la cuenta creada). |
| `POST /admin/users/:id/deactivate` | Sesión admin | Desactiva la cuenta y revoca todas sus sesiones (`200 {"user":{...}}`); `400 {"error":{"message":"Cannot deactivate your own account"}}` si el admin intenta desactivarse; `404 {"error":{"message":"User not found"}}`. Es idempotente. |
| `POST /admin/users/:id/reactivate` | Sesión admin | Reactiva la cuenta (`200 {"user":{...}}`); `404 {"error":{"message":"User not found"}}`. |
| `POST /admin/users/:id/reset-password` | Sesión admin | Body `{password}`; `200 {"ok":true}` actualizando la contraseña y revocando todas las sesiones del usuario de forma atómica; `400 {"error":{"message":"Invalid password payload"}}`; `404 {"error":{"message":"User not found"}}`. |
| `POST /admin/users/:id/resend-verification` | Sesión admin | Reenvía la verificación (`200 {"ok":true}`); `400 {"error":{"message":"Email is already verified"}}`; `404 {"error":{"message":"User not found"}}`; sin SMTP `503 {"error":{"message":"Email service is not configured"}}`; fallo de envío `502 {"error":{"message":"Could not send verification email"}}`. |

Además de los errores de cuerpo inválido, las cargas de combustible responden por guía duplicada `409` con código `FUEL_GUIDE_DUPLICATE` y mensaje `Fuel guide must be unique within a trip`, y el endpoint de crédito responde `409` con código `FUEL_LOAD_NOT_CREDIT_METHOD` cuando el método no es Shell ni Copec. La guía se compara recortada y sin distinguir mayúsculas dentro del mismo flete.

Todas las rutas `/admin/users` y `/admin/users/*` exigen sesión válida (`401` si falta o es inválida) y rol `admin` (`403 {"error":{"message":"Forbidden"}}` para cuentas no administradoras); no existe endpoint de borrado de cuentas.

Las rutas `/trips`, `/trips/*`, `/expenses`, `/expenses/*` y `/admin/users*` exigen una sesión válida; sin ella o con una cookie inválida o expirada responden `401 {"error":{"message":"Not authenticated"}}`. `/health`, `/ready` y `/auth/*` quedan públicos. Las rutas de fletes y gastos filtran por el usuario autenticado.

## Autenticación y sesión

La autenticación usa **Better Auth** sobre Drizzle/PostgreSQL con un facade propio en `/auth/*` que llama programáticamente a `auth.api.*`; no se monta el router HTTP nativo de Better Auth ni hay registro público (`disableSignUp`). Caddy no hace Basic Auth ni se reenvía `Authorization`; en producción el borde valida la sesión con `forward_auth` contra `/auth/me` antes de proxyear `/trips*`, `/expenses*` y `/admin*`, como defensa en profundidad ante un rollback solo del backend.

- **Variables del backend:** `AUTH_SESSION_SECRET` obligatoria de al menos 32 caracteres; `AUTH_BASE_URL` opcional (default `http://localhost:5173`, URL `http`/`https` válida, sin barra final; se usa como origen confiable y para los enlaces de correo `/verificar-correo?token=...` y `/restablecer?token=...`). SMTP opcional: `SMTP_HOST`, `SMTP_PORT` (default 587), `SMTP_SECURE` (default false), `SMTP_USER`/`SMTP_PASS` (juntas) y `SMTP_FROM`; si se define cualquier `SMTP_*`, `SMTP_HOST` y `SMTP_FROM` son obligatorios. La validación del entorno nunca imprime valores de secretos. `AUTH_USERNAME` y `AUTH_PASSWORD_HASH` ya no existen en el contrato.
- **Sesiones y revocación:** las sesiones se guardan en PostgreSQL (`auth_sessions`); la cookie de sesión de Better Auth es `HttpOnly`, `SameSite=Lax` y `Secure` en producción. El logout revoca solo la sesión actual; desactivar una cuenta o restablecer su contraseña revoca todas sus sesiones; la recuperación de contraseña invalida las sesiones existentes.
- **Correo y fallo seguro:** la verificación de correo y la recuperación usan tokens de un solo uso con expiración enviados por SMTP (nodemailer). Sin SMTP configurado, `forgot-password`, crear usuario y reenviar verificación responden `503 {"error":{"message":"Email service is not configured"}}` sin crear cuentas ni filtrar tokens; si el envío falla, la API responde de forma segura (`502` en las acciones admin; al crear un usuario, además se elimina la cuenta recién creada).
- **Primer administrador y gestión de cuentas:** el primer `admin` se crea con `Backend/src/scripts/createAdmin.ts` (`npx tsx src/scripts/createAdmin.ts`), que lo deja verificado y listo para iniciar sesión. Luego el administrador crea, desactiva/reactiva, restablece contraseñas y reenvía verificaciones desde `/usuarios`; desactivar o restablecer la contraseña revoca las sesiones del usuario, no hay borrado de cuentas y el admin no puede desactivarse a sí mismo. El administrador no ve datos de flota de otros usuarios.
- **Sobre de error y UI:** la API devuelve `{"error":{"message":"..."}}` con mensajes en inglés (por ejemplo `Invalid credentials`, `Not authenticated`, `Email not verified`, `User is disabled`); el frontend traduce los casos conocidos a copias es-CL (por ejemplo «Correo o contraseña incorrectos», «Debes verificar tu correo antes de iniciar sesión. Revisa tu bandeja de entrada.», «Tu cuenta está desactivada. Contacta al administrador.»).
- **Frontend:** `/login` muestra «Iniciar sesión» con «Correo», «Contraseña», botón «Entrar» y el enlace «¿Olvidaste tu contraseña?» hacia `/recuperar`; un `401`/`400` muestra «Correo o contraseña incorrectos» y un `403` distingue correo sin verificar de cuenta desactivada. Las rutas públicas `/recuperar`, `/restablecer` (con `?token=...`, contraseña de 8 a 128 caracteres y confirmación) y `/verificar-correo` (con `?token=...`) completan recuperación y verificación. Las rutas de la app (`/`, `/fletes`, `/fletes/nuevo`, `/fletes/:tripId/editar`, `/fletes/terminados`, `/fletes/papelera`, `/gastos`, `/creditos`, `/utilidad`, `/usuarios`) pasan por `RequireAuth`: mientras consulta `/auth/me` muestra «Cargando sesión»; si no hay sesión redirige a `/login` guardando la ruta original; si ya hay sesión, `/login` redirige a esa ruta o a Inicio. Un `401` de una API protegida devuelve a `/login` con el aviso «Tu sesión expiró. Inicia sesión nuevamente.». `/usuarios` es solo para administradores (`RequireAdmin` redirige a `/` a quien no tiene rol `admin`), el destino «Usuarios» aparece en la navegación y en Inicio móvil solo para ese rol, e Inicio saluda con el nombre de la sesión («Hola, {name}»). La navegación de escritorio incluye «Menú inicio», «Ver mis fletes», «Ver mis gastos», «Créditos» y «Utilidad»; en móvil Inicio incluye el enlace «Créditos». El control «Cerrar sesión» aparece únicamente en Inicio (móvil y escritorio), pide confirmación antes de cerrar y, si hay cambios pendientes de sincronizar, ofrece «Sincronizar ahora» o «Cancelar» sin descartarlos; al confirmar sin pendientes cierra la sesión en la API, limpia la caché de consultas y vuelve a `/login`.
- **Generación de secretos y recuperación:** genera `AUTH_SESSION_SECRET` con `openssl rand -base64 48`; el procedimiento de producción para crear el primer administrador, configurar SMTP, restablecer contraseñas y revocar sesiones está en [deploy/README.md](deploy/README.md).

## Pruebas

| Suite | Comando | Cobertura actual |
| --- | --- | --- |
| Backend | `cd Backend && npm test` | Pruebas de configuración, entorno, base de datos, HTTP, observabilidad, migraciones, fletes, gastos, papelera, autenticación con Better Auth, administración de usuarios y asignación de flota legacy, contra esquemas temporales de PostgreSQL. Los conteos vigentes se verifican con el comando. |
| Frontend unitario | `cd Frontend && npm run test:unit` | **345 pruebas** de dominio puro y helpers (estados, saldo, saldo mensual con arrastre, gráfica de gastos del mes, utilidad mensual, etiquetas de la torta, rendimiento, resumen mensual, orden, paginación de fletes y movimientos, filtros de gastos, categorías estáticas, movimientos, fechas, números, ganancia del flete, formato CLP en vivo y agrupado de odómetros con cursor, créditos, validaciones de cargas, defaults de formularios, motor y servicio offline, sesión, logout y gestión de usuarios). |
| Frontend E2E | `cd Frontend && npm run test:e2e` | **295 pruebas en 74 archivos** con Playwright/Chromium: login real por correo y contraseña, recuperación y verificación de correo, gestión de usuarios, logout con confirmación y reintento, saludo dinámico, caché, estados de carga, fletes terminados y reapertura, papelera y retención, gastos (incluidos Pasajes, descripción de Otros y la marca visual «Por revisar»), combustible (fecha, guía única, métodos de crédito y odómetros agrupados con pegado y recarga), créditos, abonos con categorías, defaults de categoría/método, formato CLP del valor del flete, alineación del método de pago en la fila de carga, botón volver atrás de terminados en escritorio, modo sin conexión y sincronización, navegación y layouts. Los conteos vigentes se verifican con el comando. |

Las pruebas del backend usan conexiones y esquemas temporales propios y no tocan los datos reales. La suite E2E levanta la API Express y un esquema PostgreSQL aislado por worker (`gestion_rutas_e2e_w<N>`) que se crea, migra y borra por corrida; cada prueba inicia sesión con el login real (`POST /auth/login`) por correo y contraseña usando los fixtures, sin bypass de producción, y captura el correo en lugar de enviarlo por red. La ejecución local, puertos y variables de la suite están en [Frontend/e2e/README.md](Frontend/e2e/README.md).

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

El runner es idempotente: aplica solo pendientes, registra lo aplicado en `drizzle.__drizzle_migrations` y ejecuta `CREATE INDEX CONCURRENTLY` fuera de transacción (omite índices válidos y elimina índices inválidos antes de reintentar). La migración `0006_add_trash_deleted_at` agrega `deleted_at` nullable a `trips` y `expenses`; `0007_create_auth_tables` crea las tablas de Better Auth (`auth_users`, `auth_sessions`, `auth_accounts`, `auth_verifications`); `0008_add_user_ownership` agrega `user_id` con FK e índice a `trips` y `expenses`; y `0009_remove_automatic_legacy_transfer` elimina la transferencia automática al primer administrador; `0013_add_expense_category_catalog` normaliza categorías desconocidas a `other` y agrega el CHECK del catálogo estático (`toll`, `parts`, `food`, `other`, más `fuel` legado), conservando `concept` y las filas `fuel` antiguas; y `0014_add_fuel_credit_expense_categories` amplía el catálogo con `fares` (Pasajes) en el CHECK de gastos, agrega `fuel_date`, `fuel_guide`, `credit_paid` (falso por defecto) y `credit_paid_at` a `fuel_loads`, crea el índice de créditos por flete/método/estado/fecha y el índice único de guía normalizada (`lower(btrim(fuel_guide))`) por flete cuando no es nula; `0015_add_advance_category` agrega `category` nullable a `advances` con CHECK del catálogo de gastos, conservando `null` para históricos; `0016_add_advance_fuel_category` amplía el CHECK de categorías de abono con `fuel` («Combustible (efectivo)»), preservando los históricos. Si existieran fletes o gastos anteriores a 0008, las migraciones los conservan bajo la cuenta placeholder desactivada (`legacy-fleet-owner`, `ban_reason` `Pending explicit fleet assignment`) hasta que se asignen explícitamente; la migración no asume tablas vacías. El orden de despliegue es: backup verificado, aplicar migraciones (`0007`, `0008`, `0009`, `0014`, `0015` y `0016` incluidas) con `npm run db:migrate` usando conexión directa o session/direct (puerto 5432, no el transaction pooler 6543), reconstruir/recrear la API, crear el administrador principal (el dueño de la app), crear o verificar el usuario familiar designado (rol `user`) desde `/usuarios` o el flujo existente, y ejecutar desde `Backend` con las variables de base de datos `npx tsx src/scripts/assignLegacyFleet.ts --email <correo-del-familiar>` para asignar la flota legacy al usuario designado. El script es de un solo uso, informa los conteos movidos y falla de forma segura si no queda placeholder pendiente o falta el usuario destino; luego verifica los conteos movidos, el login del familiar y que el administrador no vea la flota familiar, además de `/health`, `/ready`, `/login` y que `/trips` y `/admin/users` sin sesión respondan `401`. La purga de la papelera corre en segundo plano después del arranque y cada hora con un try-lock no bloqueante. Para comprobar la conectividad antes de levantar la API está `npm run db:check`. El procedimiento de producción y rollback está en [deploy/README.md](deploy/README.md).

## Despliegue en producción

El entorno real corre en una instancia **OCI Ubuntu ARM64** con dominio `gestionaturuta.duckdns.org` y Docker Compose en `/home/ubuntu/gestionaturuta`: una API Express en un contenedor interno (`gestionaturuta-api`, puerto 3000 nunca publicado) y un Caddy interno (`gestionaturuta-caddy`) detrás de un Caddy externo que renueva el certificado HTTPS de Let's Encrypt. La autenticación es la de la app (Better Auth con login por correo y contraseña, sin Basic Auth en Caddy), con rate limit en el borde de 60 eventos por minuto por IP, `forward_auth` para las rutas protegidas y cabeceras CSP/seguridad. Hay backups automáticos diarios con prueba de restauración aislada y un chequeo de disponibilidad cada 10 minutos.

El runbook operativo completo —arquitectura real, secretos y rotación, comandos de Compose, validación y recarga de Caddy, backups y restauración, monitoreo, reinicio y rollback— está en [deploy/README.md](deploy/README.md).

## Documentación

- [deploy/README.md](deploy/README.md): despliegue real en producción, operación, backups, monitoreo y rollback.
- [Frontend/e2e/README.md](Frontend/e2e/README.md): ejecución de las pruebas E2E y convenciones de la suite.
- [design/system.md](design/system.md): sistema visual y tokens de diseño.
- [plan.md](plan.md): historias, criterios de aceptación, decisiones aprobadas y lista de pruebas.
- [backlog.md](backlog.md): alcance y estado general de las historias.
- [PRODUCT.md](PRODUCT.md): definición del producto.
- [odd/tasks/production-review-login.md](odd/tasks/production-review-login.md): specs y evidencia de la revisión de producción y el login propio.
