# Runbook de producción — Gestión de rutas

Guía operativa del despliegue real que está corriendo en Oracle Cloud Infrastructure (OCI) con **Docker Compose, Caddy interno y un Caddy externo existente**. Reemplaza al plan anterior de host con systemd y Basic Auth: hoy la autenticación con correo y contraseña (Better Auth, sesiones en PostgreSQL) y la gestión de usuarios las resuelve la propia aplicación desde `/login` y `/usuarios`, el backend corre en un contenedor interno y Caddy ya no pide Basic Auth.

Para desarrollo local, stack, estructura del repositorio y pruebas, ver el [README raíz](../README.md).

## 1. Arquitectura en producción

```text
Internet
  │  HTTPS (Let's Encrypt automático, puertos 80/443)
  ▼
Caddy externo: challenge-alura-one-caddy-1
  red: challenge-alura-one_default
  bloque agregado:
    gestionaturuta.duckdns.org { reverse_proxy gestionaturuta-caddy:8080 }
  │
  ▼
Caddy interno: gestionaturuta-caddy (Caddy v2.11.9 + github.com/mholt/caddy-ratelimit)
  escucha :8080 (solo red Docker; no publicado al host)
  ├── /srv/gestion-rutas/Frontend/dist  → SPA estática (incluye /login, /recuperar, /restablecer, /verificar-correo y /usuarios)
  ├── /auth, /auth/*, /health, /ready  → reverse_proxy gestionaturuta-api:3000
  └── /trips, /trips/*, /expenses, /expenses/*, /admin, /admin/*
        → forward_auth /auth/me + reverse_proxy gestionaturuta-api:3000
              │  red interna de Compose; puerto 3000 nunca publicado
              ▼
        PostgreSQL gestionado (Supabase) con sslmode=verify-full y CA
```

| Componente | Estado actual |
| --- | --- |
| Host | Instancia OCI **Ubuntu ARM64**, directorio de la app `/home/ubuntu/gestionaturuta`. |
| Dominio | `gestionaturuta.duckdns.org` (DuckDNS apuntando a la IP pública de la instancia). |
| Orquestación | Docker Compose mediante `/usr/local/bin/docker-compose` **v5.3.1**; el plugin `docker compose` no está instalado. |
| API | Contenedor `gestionaturuta-api`, solo en la red interna de Compose, healthcheck contra `/ready`; el puerto `3000` nunca se publica en el host ni en el firewall. |
| Caddy interno | Contenedor `gestionaturuta-caddy`, Caddy **v2.11.9** compilado con `github.com/mholt/caddy-ratelimit`; sirve el frontend desde `/srv/gestion-rutas/Frontend/dist`, escucha en `:8080`, confía en proxies `172.18.0.0/16` y aplica rate limit con clave `{client_ip}`. |
| Borde público | Caddy externo existente `challenge-alura-one-caddy-1`, en la red `challenge-alura-one_default`, con el bloque de sitio agregado `gestionaturuta.duckdns.org { reverse_proxy gestionaturuta-caddy:8080 }`. También sirve `bimbambuy.duckdns.org`. |
| TLS | Let's Encrypt automático en el Caddy externo. |
| Autenticación | Better Auth con correo y contraseña, sesiones en PostgreSQL (`auth_sessions`), sin registro público y con verificación de correo y recuperación por SMTP. El administrador gestiona cuentas en `/usuarios` sin acceso a datos de flota ajenos. **Basic Auth fue eliminado de Caddy**; `config/caddy.conf` también fue eliminado. |
| Protección de borde | Rate limit de 60 eventos por minuto por IP en el Caddy interno (antes del proxy/login), `forward_auth` contra `/auth/me` para `/trips*`, `/expenses*` y `/admin*` (defensa en profundidad ante un rollback solo de la API) y cabeceras de seguridad/CSP. |
| Backups | Timer systemd `gestionaturuta-backup.timer` diario a las 07:15 UTC, con prueba de restauración aislada. |
| Monitoreo | Workflow de GitHub Actions cada 10 minutos contra `/`, `/health`, `/ready`, `/login` y `POST /auth/login` con un correo válido inexistente y contraseña de prueba (espera `401 Invalid credentials`). |

El Caddy interno expone:

- `/auth` y `/auth/*`, `/admin` y `/admin/*`, más las rutas de API (`/trips`, `/trips/*`, `/expenses`, `/expenses/*`, `/health`, `/ready`), hacia `gestionaturuta-api:3000`.
- Las rutas protegidas `/trips`, `/trips/*`, `/expenses`, `/expenses/*`, `/admin` y `/admin/*` pasan primero por `forward_auth` hacia `/auth/me`: Caddy reenvía la cookie de sesión al backend y solo continúa si la sesión es válida. Si se revierte solo la API a una versión sin auth, el borde sigue negando el acceso en lugar de exponer datos.
- Cabeceras `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy` y CSP compatible con Vite/React/PrimeReact.
- Límite de cuerpo de `100kb`, `-Authorization` en el proxy (la sesión viaja por cookie; no se reenvía una credencial vieja) y caché diferenciada para assets inmutables, fuentes/favicon e `index.html` con `no-cache`.
- El resto es la SPA estática con fallback a `index.html`; la SPA es pública para que la pantalla `/login` cargue sin sesión, pero los datos y la API quedan protegidos por el backend y por el `forward_auth` del borde.

Cualquier cambio en el Caddy externo debe preservar el bloque de `bimbambuy.duckdns.org` y los demás sitios que comparte ese contenedor.

## 2. Layout del servidor

```text
/home/ubuntu/gestionaturuta/
  app/                       # código del proyecto desde git archive HEAD (Frontend y Backend)
  docker/
    backend.Dockerfile
    caddy.Dockerfile
    Caddyfile                # Caddyfile real del Caddy interno (no es deploy/Caddyfile)
  config/
    backend.conf             # variables reales del backend, modo 600, NUNCA en git
    # caddy.conf fue eliminado al quitar Basic Auth
  certs/
    prod-ca-2021.crt         # CA pública de Supabase para verificar TLS
  ops/
    backup-db.sh             # script de backup ejecutado por el timer systemd
  backups/                   # dumps y checksums, modo 700
  compose.yml                # definición de los contenedores (Compose v5.3.1)
```

Archivos del repositorio y su relación con producción:

| Archivo en el repo | Uso real |
| --- | --- |
| `Backend/` y `Frontend/` | Se exportan al servidor en `app/` desde `git archive HEAD` y se compilan en las imágenes Docker. |
| `deploy/Caddyfile` | Plantilla de borde equivalente (dominio, `127.0.0.1:3000`, login propio y `forward_auth` para `/trips*`, `/expenses*` y `/admin*`); **no** es el Caddyfile de producción. El real es `docker/Caddyfile` en el servidor. |
| `deploy/caddy.env.example` | Plantilla de `APP_DOMAIN` para el plan de host; el Caddy interno actual no usa secretos ni `config/caddy.conf`. |
| `deploy/backend.env.example` | Plantilla documentada de variables del backend (base, Better Auth, `AUTH_BASE_URL` y SMTP opcional), solo con placeholders. |
| `deploy/gestion-rutas-api.service` | Unidad systemd histórica; **no se usa** en el despliegue actual, donde los contenedores los gestiona Compose. |

## 3. Red, DNS y TLS

- DuckDNS mantiene `gestionaturuta.duckdns.org` apuntando a la IP pública de la instancia OCI.
- Solo el Caddy externo publica `80/tcp` y `443/tcp`; renueva el certificado con ACME automáticamente. No abras el puerto `3000` en OCI, firewall ni Compose.
- El contenedor `gestionaturuta-caddy` está conectado también a la red `challenge-alura-one_default` para que el Caddy externo resuelva `gestionaturuta-caddy:8080` por nombre.
- El Caddy interno confía en `trusted_proxies 172.18.0.0/16` para tomar la IP real del cliente desde `X-Forwarded-For`; por eso el rate limit usa `{client_ip}` y no la IP del Caddy externo.
- El Caddy interno aplica `rate_limit` de **60 eventos por minuto por IP** antes de derivar al login o a la API. La API Express no implementa un limitador propio: el control de abuso vive en el borde.

## 4. Configuración, secretos y rotación

### Variables del backend

La configuración real vive en `/home/ubuntu/gestionaturuta/config/backend.conf`, con permisos `600` y propiedad del usuario que ejecuta Compose. **Nunca se commitea** ni se copia a `app/`, `backups/` o documentación. La plantilla de referencia es [`deploy/backend.env.example`](backend.env.example) (placeholders, sin credenciales reales).

Variables relevantes:

```dotenv
NODE_ENV=production
DATABASE_URL='postgresql://USUARIO:CONTRASENA@HOST:5432/postgres?sslmode=verify-full'
DB_SSL_CA_PATH=/home/ubuntu/gestionaturuta/certs/prod-ca-2021.crt
# HOST: interfaz de escucha dentro del contenedor; el puerto 3000 no se publica al host.
PORT=3000
DB_POOL_MAX=5
DB_CONNECT_TIMEOUT_SECONDS=10
DB_IDLE_TIMEOUT_SECONDS=30
DB_QUERY_TIMEOUT_SECONDS=15
DB_MAX_LIFETIME_SECONDS=600
SHUTDOWN_DRAIN_MS=10000
READINESS_TIMEOUT_MS=2000
AUTH_SESSION_SECRET='<secreto-aleatorio-de-al-menos-32-caracteres>'
AUTH_BASE_URL='https://gestionaturuta.duckdns.org'
# SMTP opcional (recomendado en producción para verificación y recuperación)
SMTP_HOST='smtp.example.test'
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER='<usuario-smtp>'
SMTP_PASS='<clave-smtp>'
SMTP_FROM='Gestiona Tu Ruta <no-reply@example.test>'
```

- `NODE_ENV=production` activa las cookies `Secure` de Better Auth y exige `sslmode=verify-full` (la API rechaza ausente, `disable`, `prefer`, `allow` y `require`).
- `AUTH_SESSION_SECRET` es obligatorio y debe tener al menos 32 caracteres; Better Auth lo usa para las sesiones en PostgreSQL (`auth_sessions`) y la cookie de sesión. La API lo valida al arrancar y nunca imprime su valor en los errores.
- `AUTH_BASE_URL` es opcional (por defecto `http://localhost:5173`), debe ser una URL `http` o `https` válida (se le quitan barras finales) y se usa como origen confiable y para armar los enlaces de los correos: `{AUTH_BASE_URL}/verificar-correo?token=...` y `{AUTH_BASE_URL}/restablecer?token=...`. En producción debe ser `https://gestionaturuta.duckdns.org`.
- SMTP es opcional (`nodemailer`): `SMTP_HOST`, `SMTP_PORT` (587 por defecto, rango 1–65535), `SMTP_SECURE` (`false` por defecto; `true`/`1` o `false`/`0`), `SMTP_USER` y `SMTP_PASS` (juntas o ambas omitidas) y `SMTP_FROM`. Si se define cualquier variable `SMTP_*`, `SMTP_HOST` y `SMTP_FROM` son obligatorios. Sin SMTP configurado la API arranca y el login funciona, pero `POST /auth/forgot-password`, `POST /admin/users` y `POST /admin/users/:id/resend-verification` responden `503 {"error":{"message":"Email service is not configured"}}` sin crear cuentas ni filtrar tokens; un fallo de envío con SMTP configurado se maneja de forma segura (`502` en las acciones admin; al crear un usuario, además se elimina la cuenta recién creada). Configura SMTP en producción para habilitar la verificación de cuentas nuevas y la recuperación de contraseña.
- Las antiguas `AUTH_USERNAME` y `AUTH_PASSWORD_HASH` ya no se usan; si quedan en `config/backend.conf` se pueden eliminar.
- Para migraciones y `pg_dump`/`pg_restore`, usa una conexión directa o session/direct (puerto 5432), no el transaction pooler (6543) de Supabase. El cliente de la app usa `prepare:false`, compatible con pooler.

### Certificado CA de Supabase

`certs/prod-ca-2021.crt` autentica el certificado del servidor PostgreSQL. Descárgalo y verifica su huella:

```bash
sudo mkdir -p /home/ubuntu/gestionaturuta/certs
sudo curl -fsSL https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt \
  -o /home/ubuntu/gestionaturuta/certs/prod-ca-2021.crt
sudo chmod 644 /home/ubuntu/gestionaturuta/certs/prod-ca-2021.crt
sha256sum /home/ubuntu/gestionaturuta/certs/prod-ca-2021.crt
# Debe imprimir: 700723581420dd1ac98fd7e9ac529f0ef210eadcaf87fc868a3ad7d114c2f3b7
```

Deja `DB_SSL_CA_PATH=/home/ubuntu/gestionaturuta/certs/prod-ca-2021.crt` y `sslmode=verify-full` en `DATABASE_URL`.

### Generar `AUTH_SESSION_SECRET`

```bash
openssl rand -base64 48
```

Pega el resultado como `AUTH_SESSION_SECRET` en `config/backend.conf` (mínimo 32 caracteres; el valor generado cumple de sobra). Nunca lo commitees ni lo pegues en logs o reportes.

### Crear el primer administrador

El bootstrap se hace con `Backend/src/scripts/createAdmin.ts`, que crea una cuenta `admin` con correo verificado y contraseña hasheada sin exponer registro público. No hay alias npm en `Backend/package.json`: se invoca con `npx tsx src/scripts/createAdmin.ts` (desde `app/Backend` con dependencias instaladas o desde una copia equivalente; requiere las migraciones aplicadas y `DATABASE_URL` y `AUTH_SESSION_SECRET` en el entorno).

Acepta `--name`, `--email`, `--password`, las variables `ADMIN_NAME`/`ADMIN_EMAIL`/`ADMIN_PASSWORD` o la contraseña por entrada estándar. Prefiere la entrada estándar para que la contraseña no quede en el historial ni en `ps`:

```bash
cd /home/ubuntu/gestionaturuta/app/Backend
# Exporta DATABASE_URL y AUTH_SESSION_SECRET de config/backend.conf en el entorno.
read -rsp 'Contraseña inicial: ' PW; echo
printf '%s' "$PW" | npx tsx src/scripts/createAdmin.ts --name 'Administración' --email 'admin@example.com'
unset PW
```

El script imprime un JSON `{"status":"ok","user":{...}}` sin contraseña ni hash; si el correo ya existe o los datos son inválidos falla con `[auth] admin bootstrap failed: ...` y código de salida 1. No modifica cuentas existentes. Después, el administrador inicia sesión en `/login` y crea las demás cuentas desde `/usuarios`.

### Asignar la flota legacy a un usuario designado

La migración `0008_add_user_ownership` conserva los fletes y gastos anteriores bajo la cuenta placeholder desactivada `legacy-fleet-owner`, y `0009_remove_automatic_legacy_transfer` ya no los transfiere automáticamente al primer administrador. El administrador principal (dueño de la app) puede ser un administrador sin flota; la flota legacy se asigna explícitamente al usuario familiar designado con rol `user`.

Requisitos: migraciones aplicadas, usuario familiar creado, verificado y activo con rol `user`, y `DATABASE_URL` de `config/backend.conf` en el entorno. Desde `app/Backend` (con dependencias instaladas o copia equivalente):

```bash
cd /home/ubuntu/gestionaturuta/app/Backend
npx tsx src/scripts/assignLegacyFleet.ts --email <correo-del-usuario-designado>
```

El script imprime un JSON con el usuario destino (`id`, `email`, `role`) y los conteos movidos (`moved.trips`, `moved.expenses`), elimina el placeholder y conserva fletes, gastos, cargas de combustible y abonos. Es de un solo uso: una segunda ejecución falla de forma segura con `No pending legacy fleet to assign`, un correo inexistente con `Target user not found`, un correo inválido con `Invalid target email`, un administrador con `Target user must have role user`, una cuenta desactivada con `Target user is disabled` y una cuenta sin verificar con `Target user email is not verified`, sin modificar filas. Verifica después el login del familiar (debe ver la flota asignada) y que el administrador no vea la flota familiar; el administrador gestiona cuentas pero no ve datos de flota de otros usuarios.

### Restablecer contraseñas y cuentas de administrador

- Desde `/usuarios`, un administrador puede crear usuarios (nombre, correo y contraseña inicial), desactivarlos/reactivarlos, restablecer la contraseña de otro usuario y reenviar la verificación de correo. La interfaz omite restablecer la contraseña de la propia cuenta y el backend impide que un administrador se desactive a sí mismo. No hay borrado de cuentas.
- Desactivar un usuario revoca todas sus sesiones y le impide iniciar sesión; reactivarlo le permite volver a entrar. Restablecer la contraseña actualiza la credencial y revoca todas las sesiones del usuario en una transacción atómica.
- Si un usuario (incluido un administrador) olvidó su contraseña y SMTP está configurado, puede usar `/recuperar` y el enlace de `/restablecer` con token de un solo uso que expira; un restablecimiento exitoso revoca las sesiones existentes.
- Si el único administrador olvidó su contraseña y SMTP no está configurado, crea otro administrador con un correo distinto usando `createAdmin.ts`, inicia sesión con esa cuenta y restablece la contraseña del administrador original desde `/usuarios`. El script rechaza correos ya existentes.

### Aplicar cambios de secretos o configuración

Los cambios de variables de entorno requieren **recrear** el contenedor de la API (no basta un `restart`, porque el entorno se carga al crear el contenedor):

```bash
cd /home/ubuntu/gestionaturuta
/usr/local/bin/docker-compose -f compose.yml up -d --force-recreate
```

Verifica después `/health`, `/ready`, que `/login` carga (`200`) y que `/trips` y `/admin/users` sin cookie responden `401`.

### Revocar sesiones e invalidar todas las sesiones

Las sesiones viven en PostgreSQL (`auth_sessions`). El logout (`POST /auth/logout`) revoca solo la sesión actual; desactivar un usuario o restablecer su contraseña desde `/usuarios` revoca todas sus sesiones. Para expulsar a todas las cuentas de golpe en una emergencia:

1. Genera un secreto nuevo con `openssl rand -base64 48`.
2. Reemplaza `AUTH_SESSION_SECRET` en `config/backend.conf`.
3. Recrea los contenedores con `/usr/local/bin/docker-compose -f compose.yml up -d --force-recreate`.

Las cookies firmadas con el secreto anterior dejan de verificar y `/auth/me` o cualquier ruta protegida responde `401 {"error":{"message":"Not authenticated"}}`; hay que iniciar sesión de nuevo. La rotación de `AUTH_SESSION_SECRET` no borra por sí sola las filas de `auth_sessions`, pero las cookies viejas quedan inutilizables; para revocar las sesiones de un usuario concreto usa desactivar o restablecer su contraseña.

### Comprobaciones públicas rápidas

```bash
curl -fsS https://gestionaturuta.duckdns.org/health            # {"status":"ok"}
curl -fsS https://gestionaturuta.duckdns.org/ready             # {"status":"ready"}
curl -sS -o /dev/null -w '%{http_code}\n' https://gestionaturuta.duckdns.org/login       # 200
curl -sS -o /dev/null -w '%{http_code}\n' https://gestionaturuta.duckdns.org/trips       # 401 sin cookie
curl -sS -o /dev/null -w '%{http_code}\n' https://gestionaturuta.duckdns.org/admin/users # 401 sin cookie
curl -sS -o /dev/null -w '%{http_code}\n' -X POST -H 'Content-Type: application/json' \
  --data '{"email":"uptime-probe@example.invalid","password":"__uptime_probe__"}' \
  https://gestionaturuta.duckdns.org/auth/login                                          # 401
```

La prueba de login real se hace en el navegador o con un cliente HTTP; no guardes la contraseña en scripts ni en el historial de la shell.

## 5. Operación con Docker Compose y Caddy

Usa siempre `/usr/local/bin/docker-compose` (v5.3.1); el subcomando `docker compose` no está disponible. Todos los comandos se ejecutan desde el directorio de la app:

```bash
cd /home/ubuntu/gestionaturuta

# Estado y logs de los contenedores
/usr/local/bin/docker-compose -f compose.yml ps
/usr/local/bin/docker-compose -f compose.yml logs -f --tail=200
docker logs -f gestionaturuta-api
docker logs -f gestionaturuta-caddy

# Levantar o aplicar cambios
/usr/local/bin/docker-compose -f compose.yml up -d
/usr/local/bin/docker-compose -f compose.yml up -d --build
/usr/local/bin/docker-compose -f compose.yml up -d --force-recreate

# Salud del contenedor de la API (healthcheck contra /ready)
docker inspect --format '{{.State.Health.Status}}' gestionaturuta-api

# Comprobar que la API y el Caddy interno no publican puertos al host
docker port gestionaturuta-api
docker port gestionaturuta-caddy
```

El backend compilado queda en la imagen; `config/backend.conf` se inyecta como entorno del contenedor y `docker/Caddyfile` define el comportamiento del Caddy interno.

### Actualizar el código

1. Si el cambio incluye migraciones, haz primero un backup y revisa la sección de backups.
2. Actualiza `app/` con `git archive HEAD` del commit deseado (el código no se edita a mano en el servidor).
3. Si el despliegue incluye cambios de Caddy, actualiza el `docker/Caddyfile` local del servidor: no viene de `git archive` y debe contener las reglas de `deploy/Caddyfile` del repo adaptadas al upstream de producción `gestionaturuta-api:3000`. En particular, `/admin` y `/admin/*` deben estar en `@protected` (con `forward_auth` a `/auth/me`) y en `@api` (proxy al backend); si faltan, esas rutas caen al fallback SPA y dejan de llegar a la API. Valídalo antes de reconstruir con la imagen actual y después dentro del contenedor nuevo (si el archivo usa variables de entorno, pásalas con `-e`):

   ```bash
   cd /home/ubuntu/gestionaturuta
   docker run --rm --entrypoint caddy \
     -v /home/ubuntu/gestionaturuta/docker/Caddyfile:/etc/caddy/Caddyfile:ro \
     "$(docker inspect --format '{{.Config.Image}}' gestionaturuta-caddy)" \
     validate --config /etc/caddy/Caddyfile --adapter caddyfile

   # Tras reconstruir y recrear:
   docker exec gestionaturuta-caddy caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
   ```

4. Aplica las migraciones pendientes con `npm run db:migrate` usando conexión directa o session/direct (5432).
5. Reconstruye y recrea: `/usr/local/bin/docker-compose -f compose.yml up -d --build`.
6. Si no existe un administrador, créalo con `createAdmin.ts` (sección 4). Si hay flota legacy pendiente, crea o verifica el usuario designado (`user`) y ejecuta la asignación explícita de la sección 4.
7. Verifica `/health`, `/ready`, `/login` (`200`), `/trips` y `/admin/users` sin sesión (`401`) y un login real en el navegador. Comprueba además `/admin/users` con la sesión del administrador en el navegador: debe responder `200` con la API (la pantalla `/usuarios` lista las cuentas) y no `200` con el HTML del fallback SPA; si sin cookie devuelve HTML en lugar de `401`, falta actualizar el `docker/Caddyfile` del servidor.

### Migraciones

Las migraciones Drizzle están versionadas en `app/Backend/drizzle/` y se registran en `drizzle.__drizzle_migrations`. La migración `0006_add_trash_deleted_at` agrega las columnas nullable `deleted_at` a `trips` y `expenses` para la papelera con retención de 30 días. Las migraciones `0007_create_auth_tables` y `0008_add_user_ownership` crean las tablas de Better Auth (`auth_users`, `auth_sessions`, `auth_accounts`, `auth_verifications`) y agregan `user_id` con FK e índice a `trips` y `expenses`; `0009_remove_automatic_legacy_transfer` elimina la transferencia automática al primer administrador. Si existieran fletes o gastos anteriores a 0008, las migraciones los conservan bajo la cuenta placeholder desactivada (`legacy-fleet-owner`, `ban_reason` `Pending explicit fleet assignment`) hasta que se asignen explícitamente; la migración no asume tablas vacías. El procedimiento seguro es:

1. Backup manual y verificación del dump.
2. Aplicar `npm run db:migrate` con la `DATABASE_URL` de `config/backend.conf` usando conexión directa o session/direct (5432), ya sea desde una copia con dependencias instaladas o dentro del contenedor si la imagen conserva `tsx`.
3. Reconstruir y recrear la API con Compose (`/usr/local/bin/docker-compose -f compose.yml up -d --build`) y crear el administrador principal (el dueño de la app) si no existe (sección 4).
4. Crear o verificar desde `/usuarios` (o el flujo existente) el usuario familiar designado con rol `user`; no lo asignes como administrador.
5. Desde `app/Backend` y con `DATABASE_URL` en el entorno, ejecutar `npx tsx src/scripts/assignLegacyFleet.ts --email <correo-del-usuario-designado>` para mover la flota legacy al usuario designado. El script es de un solo uso, informa `moved.trips`/`moved.expenses` y falla de forma segura si no queda placeholder pendiente (`No pending legacy fleet to assign`) o si el correo destino no existe (`Target user not found`), sin modificar filas.
6. Verificar los conteos movidos, el login del familiar (debe ver su flota) y que el administrador no vea la flota familiar; verificar además `/health`, `/ready`, `/login` (`200`) y que `/trips` y `/admin/users` sin sesión respondan `401`. Después de quedar escuchando, la API purga en segundo plano los fletes eliminados hace 30 días o más sin bloquear el arranque y repite la purga cada hora; si otra transacción retiene el lock de gastos, esa pasada se omite mediante un try-lock no bloqueante, y los fallos se registran de forma segura sin datos sensibles.

El runner es idempotente y ejecuta `CREATE INDEX CONCURRENTLY` fuera de transacción. No edites migraciones ya aplicadas ni ejecutes sus archivos SQL directamente.

### Actualización desde `7e39ed0`: migraciones `0010`–`0013`

La versión actual incluye **14 migraciones (`0000`–`0013`)**. Antes de actualizar, confirma cuáles están registradas en la base; no deduzcas su estado del código del servidor.

- `0010` agrega `trips.delivery_date`; `0012` agrega `trips.freight_value`, ambas nullable.
- `0011` agrega `fuel_loads.payment_method` y convierte gastos antiguos de combustible asociados a fletes en cargas `legacy-expense-*`. Conserva importe y posición; los campos de gasto `date`, `concept` y `needs_review` no existen en la carga resultante. Solo elimina los gastos efectivamente convertidos; preserva colisiones y gastos sin flete válido o eliminados.
- `0013` normaliza categorías desconocidas a `other` y agrega la restricción del catálogo, conservando `concept` y aceptando `fuel` legado.

Para esta actualización, antes de migrar producción:

1. Planifica una ventana sin escrituras y genera un respaldo nuevo con checksum verificado. Conserva el estado anterior y sus conteos; no imprimas registros personales ni configuración privada.
2. Restaura ese dump en la base temporal del drill de la sección 6. Primero compara tablas y conteos con **ese dump**; una copia anterior a la actualización puede tener solo 10 migraciones.
3. Sobre esa copia aislada, ejecuta `npm run db:migrate` **dos veces**, con conexión dirigida exclusivamente a la base desechable. La primera aplica lo pendiente; la segunda debe ser un no-op. Verifica **14 migraciones**, importes y conteos de combustible antes/después, categorías, colisiones y filas preservadas. Revisa el impacto de los campos de gasto que no se trasladan antes de autorizar la conversión real.
4. Solo con el ensayo correcto, aplica el runner a producción, actualiza los contenedores y verifica salud y acceso según la sección 5. No vuelvas a asignar flotas ni crear usuarios si ya están configurados.

Si falla el ensayo o no hay respaldo verificado, detén el despliegue. La restauración aislada no es permiso para sobrescribir producción.

### Validar y recargar Caddy

Para el Caddy interno:

```bash
cd /home/ubuntu/gestionaturuta
docker exec gestionaturuta-caddy caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
docker exec gestionaturuta-caddy caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile
```

Si el `docker/Caddyfile` está horneado en la imagen en vez de montado, valida el archivo antes del rebuild y aplica con `/usr/local/bin/docker-compose -f compose.yml up -d --build`; en ese caso `caddy reload` no toma el archivo nuevo del host. Comprueba la ruta montada con `docker inspect gestionaturuta-caddy` si no coincide con `/etc/caddy/Caddyfile`.

El Caddy externo (`challenge-alura-one-caddy-1`) tiene su propio Caddyfile y su propio procedimiento de recarga; valida antes de recargar y conserva intactos los bloques de los otros sitios, incluido `bimbambuy.duckdns.org`. El bloque de `gestionaturuta.duckdns.org` solo debe estar en el Caddy externo, no en `docker/Caddyfile`.

## 6. Backups y restauración

### Backup automático

El timer systemd `gestionaturuta-backup.timer` está habilitado y activo, y ejecuta el backup **todos los días a las 07:15 UTC**. El script es `/home/ubuntu/gestionaturuta/ops/backup-db.sh` y:

- Ejecuta `pg_dump` en formato custom (`-Fc`) mediante un contenedor `postgres:17-alpine`.
- Dumpa los esquemas `public` y `drizzle` (incluye las migraciones aplicadas).
- Usa la CA de Supabase (`certs/prod-ca-2021.crt`) y la conexión de `config/backend.conf`.
- Guarda el dump en `backups/` (directorio con permisos `700`) con nombre `gestionaturuta-<YYYYMMDDTHHMMSSZ>.dump` y registra/verifica su SHA-256.
- Elimina dumps con más de **14 días** de antigüedad.
- Registra la ejecución en el journal del sistema.

Verificación y mantenimiento:

```bash
systemctl status gestionaturuta-backup.timer --no-pager
systemctl list-timers --all | grep gestionaturuta
journalctl -u gestionaturuta-backup.service --no-pager -n 50
ls -lh /home/ubuntu/gestionaturuta/backups
```

En la verificación del 2026-12-22 el backup `gestionaturuta-20261222T200149Z.dump` se generó con SHA-256 correcto. Un backup no verificado no cuenta como respaldo válido: conviene repetir el drill de restauración cuando cambie el esquema o la configuración.

Los backups viven en el mismo servidor; para protegerte ante la pérdida total de la instancia, copia los dumps fuera de OCI.

### Drill de restauración aislado

Nunca restaures sobre producción ni apuntes `pg_restore` a la `DATABASE_URL` de producción. El drill usa un contenedor PostgreSQL temporal y desechable llamado `gr-restore-test`:

```bash
cd /home/ubuntu/gestionaturuta

docker run -d --name gr-restore-test \
  -e POSTGRES_HOST_AUTH_METHOD=trust \
  -e POSTGRES_DB=restore_test \
  postgres:17-alpine

# Espera a que el contenedor acepte conexiones
docker exec gr-restore-test pg_isready -U postgres -d restore_test

# Restaura el dump dentro del contenedor temporal (sin publicar puertos al host)
docker exec -i gr-restore-test pg_restore -U postgres -d restore_test --clean --if-exists \
  < backups/gestionaturuta-<timestamp>.dump

# Comprueba tablas y conteos esperados
docker exec gr-restore-test psql -U postgres -d restore_test \
  -c 'select count(*) from public.trips;' \
  -c 'select count(*) from public.expenses;' \
  -c 'select count(*) from public.advances;' \
  -c 'select count(*) from public.fuel_loads;' \
  -c 'select count(*) from public.auth_users;' \
  -c 'select count(*) from public.auth_sessions;' \
  -c 'select count(*) from drizzle.__drizzle_migrations;'

# Elimina el contenedor temporal al terminar
docker rm -f gr-restore-test
```

El drill es correcto si `pg_restore` termina sin errores, existen las tablas `public.trips`, `public.expenses`, `public.advances`, `public.fuel_loads`, `public.auth_users`, `public.auth_sessions` y `drizzle.__drizzle_migrations`, y los conteos coinciden con los esperados para ese dump y con las migraciones aplicadas (en la verificación histórica del 2026-12-22 fueron 6 migraciones). Restaurar un dump no aplica las migraciones nuevas: primero espera el número registrado en ese dump; después del ensayo de actualización con el código actual deben figurar **14**, de `0000` a `0013`. El contenedor `gr-restore-test` se elimina siempre al finalizar; producción no se toca en ningún paso.

## 7. Monitoreo y alertas

El repositorio incluye [`.github/workflows/uptime.yml`](../.github/workflows/uptime.yml), que corre **fuera de la instancia OCI** (runner `ubuntu-latest` de GitHub Actions), por lo que sigue funcionando aunque el host esté caído:

- Se ejecuta cada **10 minutos** (`cron: '*/10 * * * *'`) y también se puede disparar a mano con `workflow_dispatch`.
- Comprueba `https://gestionaturuta.duckdns.org/` (que responda el HTML de la app), `/health` (exactamente `{"status":"ok"}`), `/ready` (exactamente `{"status":"ready"}`), `/login` (HTML con título y su asset JavaScript construido accesible) y `POST /auth/login` con un correo válido inexistente (por ejemplo `uptime-probe@example.invalid`) y una contraseña de prueba (exactamente `401` con `{"error":{"message":"Invalid credentials"}}`, sin usar secretos reales).
- Si cualquiera falla, el job termina en error y GitHub Actions envía el correo de workflow fallido al dueño/repositorio; ese es el canal de alerta acordado. Asegúrate de tener habilitadas las notificaciones de fallos de Actions.

Los workflows programados solo se ejecutan desde la rama por defecto (`main`) y con el archivo presente en ella; hasta que el workflow esté en `main` no hay chequeo automático activo. Puedes probarlo con la ejecución manual desde la pestaña Actions → «Uptime check» → «Run workflow».

Consideraciones de GitHub Actions: en un repositorio público los runners estándar son gratuitos; GitHub desactiva los workflows programados de repositorios públicos tras 60 días sin actividad en el repositorio (se reactivan desde Actions), y si el repositorio pasa a privado los minutos programados consumen la cuota incluida de Actions. Revisa la pestaña Actions si dejan de aparecer ejecuciones.

Comprobaciones operativas adicionales en el host:

- `docker inspect --format '{{.State.Health.Status}}' gestionaturuta-api` y `/ready` para la base.
- `docker logs gestionaturuta-api` buscando errores JSON estructurados; cada respuesta trae `X-Request-Id` para correlacionar.
- `docker logs gestionaturuta-caddy` por errores de proxy/rate limit.
- Espacio en disco y antigüedad/éxito de los backups.

## 8. Reinicio y arranque automático

El arranque automático fue verificado con un reinicio real de la instancia OCI el **2026-12-22**: tras el reboot, SSH volvió a responder en aproximadamente 15 segundos, Docker estaba activo, el timer de backups estaba activo, `gestionaturuta-api` estaba healthy, `gestionaturuta-caddy` estaba arriba, y las comprobaciones públicas respondieron `/login` `200`, `/health` `200`, `/ready` `200`, `/trips` sin sesión `401` y `bimbambuy.duckdns.org` `200`.

Lo que lo hace posible:

- El servicio Docker está habilitado al arranque (`systemctl is-enabled docker`).
- Los contenedores `gestionaturuta-api` y `gestionaturuta-caddy` usan `restart: unless-stopped` en Compose; el Caddy externo tiene su propio reinicio.
- `gestionaturuta-backup.timer` está habilitado (`systemctl is-enabled gestionaturuta-backup.timer`).

Procedimiento para un reinicio planificado:

```bash
sudo reboot
# Cuando vuelva SSH:
systemctl is-active docker
systemctl is-active gestionaturuta-backup.timer
cd /home/ubuntu/gestionaturuta
/usr/local/bin/docker-compose -f compose.yml ps
docker inspect --format '{{.State.Health.Status}}' gestionaturuta-api
curl -fsS https://gestionaturuta.duckdns.org/health
curl -fsS https://gestionaturuta.duckdns.org/ready
curl -sS -o /dev/null -w '%{http_code}\n' https://gestionaturuta.duckdns.org/trips        # 401 sin sesión
curl -sS -o /dev/null -w '%{http_code}\n' https://gestionaturuta.duckdns.org/admin/users # 401 sin sesión
```

## 9. Rollback e incidentes

- **Aplicación:** el rollback de código solo es seguro entre versiones compatibles con el esquema y los datos actuales (hasta `0013` en esta versión). Volver al código anterior no revierte el traslado de gastos de combustible de `0011` ni las categorías normalizadas por `0013`; conserva el respaldo previo verificado y ensaya la compatibilidad antes de elegir un commit de rollback. Vuelve `app/` a un commit compatible con `git archive`, ejecuta `/usr/local/bin/docker-compose -f compose.yml up -d --build`; mantén `config/backend.conf` actualizado a las variables de esa versión. Verifica `/health`, `/ready`, `/login` y `/trips` y `/admin/users` sin sesión (`401`). Si necesitas volver a una versión anterior a Better Auth o a la propiedad por usuario, restaura el último backup previo en una base nueva: las migraciones son forward-only y `trips.user_id`/`expenses.user_id` quedan `NOT NULL`.
- **Caddy interno:** restaura el `docker/Caddyfile` anterior, valida y recarga (o reconstruye/recrea si el archivo está en la imagen). Comprueba `/login` y que `/trips` y `/admin/users` sin sesión sigan devolviendo `401`.
- **Caddy externo:** si el problema viene del bloque proxy, quita el bloque de `gestionaturuta.duckdns.org` y recarga ese Caddy; confirma que `bimbambuy.duckdns.org` sigue respondiendo y revisa los logs de TLS/proxy.
- **Emergencia de sesiones:** si necesitas expulsar a todos los usuarios, rota `AUTH_SESSION_SECRET` y recrea la API (sección 4). Para revocar las sesiones de un usuario concreto, desactívalo o restablécele la contraseña desde `/usuarios`. Si un administrador olvidó su contraseña, usa `/recuperar` con SMTP o crea otro administrador con `createAdmin.ts` y restablece la contraseña desde `/usuarios`.
- **Base de datos:** las migraciones son forward-only. Si un despliegue deja datos o esquema incompatibles, restaura el último backup verificado en una base **nueva** (o en producción solo con ventana de mantenimiento y backup previo del estado actual), re-apunta `DATABASE_URL`, recrea la API y repite `/health` y `/ready`. Nunca restaures a ciegas sobre producción.
- **Si `/ready` falla pero `/health` responde:** el proceso está vivo pero la base o el TLS no responden; revisa `DATABASE_URL`, `DB_SSL_CA_PATH`, conectividad y logs antes de reiniciar o hacer rollback.

## 10. Reglas de seguridad y decisiones aceptadas

- El login y la sesión son de la aplicación: Better Auth con correo y contraseña, sin registro público, verificación de correo obligatoria, recuperación y verificación por SMTP, y sesiones en PostgreSQL (`auth_sessions`) revocables por logout, desactivación o restablecimiento de contraseña. La cookie de sesión es `HttpOnly`, `SameSite=Lax` y `Secure` en producción. Caddy no hace Basic Auth.
- El administrador gestiona cuentas pero no obtiene acceso a datos de flota ajenos; no hay borrado de cuentas y el administrador no puede desactivarse a sí mismo. La flota legacy no se transfiere automáticamente al crear el primer administrador: queda bajo el placeholder desactivado hasta la asignación explícita al usuario designado.
- El puerto de la API (`3000`) no se publica en el host, en OCI ni en el firewall; solo el Caddy externo expone `80`/`443`. La API no recibe CORS wildcard.
- El rate limit de 60 eventos/minuto por IP se aplica en el Caddy interno, con `trusted_proxies` para tomar la IP real del cliente; no se agrega limitador en Express.
- `config/backend.conf` (600), dumps en `backups/` (700), contraseñas y secretos reales nunca van a Git; los archivos del repo solo usan placeholders de ejemplo.
- No se despliega `npm run e2e:server` ni se expone `/__e2e/*` en producción; Caddy solo proxea las rutas de API listadas.
- Una sola instancia con múltiples usuarios: cada cuenta ve solo sus datos y el administrador no accede a datos de flota ajenos. No hay paginación en la API ni coordinación multi-instancia; conviene revisar agregados/paginación si el volumen por usuario supera aproximadamente 500 fletes o 2.000 gastos, o si una pantalla tarda más de 100 ms en renderizar.
- Los archivos `deploy/Caddyfile`, `deploy/caddy.env.example` y `deploy/gestion-rutas-api.service` quedan como plantillas/legado del plan de host y no se usan en el despliegue actual.
