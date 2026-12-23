# Runbook de producción — Gestión de rutas

Guía operativa del despliegue real que está corriendo en Oracle Cloud Infrastructure (OCI) con **Docker Compose, Caddy interno y un Caddy externo existente**. Reemplaza al plan anterior de host con systemd y Basic Auth: hoy la autenticación la resuelve la propia aplicación, el backend corre en un contenedor interno y Caddy ya no pide Basic Auth.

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
  ├── /srv/gestion-rutas/Frontend/dist  → SPA estática (incluye /login)
  ├── /auth, /auth/*, /health, /ready  → reverse_proxy gestionaturuta-api:3000
  └── /trips, /trips/*, /expenses, /expenses/*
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
| Autenticación | Login propio de la app (scrypt + cookie de sesión HMAC). **Basic Auth fue eliminado de Caddy**; `config/caddy.conf` también fue eliminado. |
| Protección de borde | Rate limit de 60 eventos por minuto por IP en el Caddy interno (antes del proxy/login), `forward_auth` contra `/auth/me` para `/trips*` y `/expenses*` (defensa en profundidad ante un rollback solo de la API) y cabeceras de seguridad/CSP. |
| Backups | Timer systemd `gestionaturuta-backup.timer` diario a las 07:15 UTC, con prueba de restauración aislada. |
| Monitoreo | Workflow de GitHub Actions cada 10 minutos contra `/`, `/health`, `/ready`, `/login` y `POST /auth/login`. |

El Caddy interno expone:

- `/auth` y `/auth/*`, más las rutas de API (`/trips`, `/trips/*`, `/expenses`, `/expenses/*`, `/health`, `/ready`), hacia `gestionaturuta-api:3000`.
- Las rutas protegidas `/trips`, `/trips/*`, `/expenses` y `/expenses/*` pasan primero por `forward_auth` hacia `/auth/me`: Caddy reenvía la cookie de sesión al backend y solo continúa si la sesión es válida. Si se revierte solo la API a una versión sin auth, el borde sigue negando el acceso en lugar de exponer datos.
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
| `deploy/Caddyfile` | Plantilla de borde equivalente (dominio, `127.0.0.1:3000`, login propio y `forward_auth`); **no** es el Caddyfile de producción. El real es `docker/Caddyfile` en el servidor. |
| `deploy/caddy.env.example` | Plantilla de `APP_DOMAIN` para el plan de host; el Caddy interno actual no usa secretos ni `config/caddy.conf`. |
| `deploy/backend.env.example` | Plantilla documentada de variables del backend, solo con placeholders. |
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
AUTH_USERNAME='<usuario-de-produccion>'
AUTH_PASSWORD_HASH='scrypt$<salt_base64url>$<hash_base64url>'
AUTH_SESSION_SECRET='<secreto-aleatorio-de-al-menos-32-caracteres>'
```

- `NODE_ENV=production` activa la cookie `Secure` y exige `sslmode=verify-full` (la API rechaza ausente, `disable`, `prefer`, `allow` y `require`).
- `AUTH_USERNAME` debe ser no vacío y de hasta 100 caracteres.
- `AUTH_PASSWORD_HASH` debe tener el formato `scrypt$<salt_base64url>$<hash_base64url>` con scrypt N=16384, r=8, p=1 y clave de 64 bytes.
- `AUTH_SESSION_SECRET` debe tener al menos 32 caracteres. La API valida las tres `AUTH_*` al arrancar y nunca imprime sus valores en los errores.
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

### Generar `AUTH_PASSWORD_HASH`

Usa el helper `hashPassword` del backend compilado (`dist/auth/password.js`). Lee la contraseña desde la entrada estándar en vez de pasarla como argumento: un argumento quedaría visible en `ps` y en el historial de la shell. Nunca guardes la contraseña en texto plano.

```bash
cd Backend    # copia compilada del backend: npm ci && npm run build (o el directorio con dist/ ya construido)
read -rsp 'Contraseña: ' PW; echo
printf '%s' "$PW" | node --input-type=module -e "import { hashPassword } from './dist/auth/password.js'; let s = ''; for await (const c of process.stdin) s += c; console.log(await hashPassword(s))"
unset PW
```

Copia únicamente la línea resultante `scrypt$...` al valor de `AUTH_PASSWORD_HASH` en `config/backend.conf`. En el servidor puedes ejecutar el mismo helper dentro del contenedor de la API o desde una copia compilada del backend; no dejes la contraseña ni el hash en archivos temporales del repositorio.

### Generar `AUTH_SESSION_SECRET`

```bash
openssl rand -base64 48
```

Pega el resultado como `AUTH_SESSION_SECRET` en `config/backend.conf` (mínimo 32 caracteres; el valor generado cumple de sobra). Nunca lo commitees ni lo pegues en logs o reportes.

### Aplicar cambios de secretos

Los cambios de variables de entorno requieren **recrear** el contenedor de la API (no basta un `restart`, porque el entorno se carga al crear el contenedor):

```bash
cd /home/ubuntu/gestionaturuta
/usr/local/bin/docker-compose -f compose.yml up -d --force-recreate
```

Verifica después `/health`, `/ready`, que `/login` carga y que `/trips` sin cookie responde `401`.

### Rotación de contraseña

1. Genera un hash nuevo con `hashPassword`.
2. Reemplaza `AUTH_PASSWORD_HASH` en `config/backend.conf` (sin tocar `AUTH_SESSION_SECRET`).
3. Recrea los contenedores con `/usr/local/bin/docker-compose -f compose.yml up -d --force-recreate`.
4. Comprueba que la contraseña anterior devuelve `401 {"error":{"message":"Invalid credentials"}}` y que la nueva inicia sesión con cookie `gestion_rutas_session` (`HttpOnly; SameSite=Lax; Secure`, 7 días). Las sesiones ya abiertas siguen siendo válidas hasta expirar, porque la cookie es stateless.

### Invalidar todas las sesiones

La cookie es un token HMAC-SHA256 sin estado en servidor. Para cerrar todas las sesiones activas:

1. Genera un secreto nuevo con `openssl rand -base64 48`.
2. Reemplaza `AUTH_SESSION_SECRET` en `config/backend.conf`.
3. Recrea los contenedores con `/usr/local/bin/docker-compose -f compose.yml up -d --force-recreate`.

Todas las cookies firmadas con el secreto anterior dejan de verificar y `/auth/me` o cualquier ruta protegida responde `401 {"error":{"message":"Not authenticated"}}`; hay que iniciar sesión de nuevo. Cambiar `AUTH_USERNAME` también invalida las cookies anteriores porque el token debe coincidir con el usuario configurado.

### Comprobaciones públicas rápidas

```bash
curl -fsS https://gestionaturuta.duckdns.org/health            # {"status":"ok"}
curl -fsS https://gestionaturuta.duckdns.org/ready             # {"status":"ready"}
curl -sS -o /dev/null -w '%{http_code}\n' https://gestionaturuta.duckdns.org/login   # 200
curl -sS -o /dev/null -w '%{http_code}\n' https://gestionaturuta.duckdns.org/trips   # 401 sin cookie
```

La prueba de login se hace en el navegador o con un cliente HTTP; no guardes la contraseña en scripts ni en el historial de la shell.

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
3. Reconstruye y recrea: `/usr/local/bin/docker-compose -f compose.yml up -d --build`.
4. Verifica `/health`, `/ready`, `/login` (`200`), `/trips` sin sesión (`401`) y un login real en el navegador.

### Migraciones

Las migraciones Drizzle están versionadas en `app/Backend/drizzle/` y se registran en `drizzle.__drizzle_migrations`. La migración `0006_add_trash_deleted_at` agrega las columnas nullable `deleted_at` a `trips` y `expenses` para la papelera con retención de 30 días. El procedimiento seguro es:

1. Backup manual y verificación del dump.
2. Aplicar `npm run db:migrate` con la `DATABASE_URL` de `config/backend.conf` usando conexión directa o session/direct (5432), ya sea desde una copia con dependencias instaladas o dentro del contenedor si la imagen conserva `tsx`.
3. Recrear la API con Compose y verificar `/health` y `/ready`. Después de quedar escuchando, la API purga en segundo plano los fletes eliminados hace 30 días o más sin bloquear el arranque y repite la purga cada hora; si otra transacción retiene el lock de gastos, esa pasada se omite mediante un try-lock no bloqueante, y los fallos se registran de forma segura sin datos sensibles.

El runner es idempotente y ejecuta `CREATE INDEX CONCURRENTLY` fuera de transacción. No edites migraciones ya aplicadas.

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
  -c 'select count(*) from drizzle.__drizzle_migrations;'

# Elimina el contenedor temporal al terminar
docker rm -f gr-restore-test
```

El drill es correcto si `pg_restore` termina sin errores, existen las tablas `public.trips`, `public.expenses`, `public.advances`, `public.fuel_loads` y `drizzle.__drizzle_migrations`, y los conteos coinciden con los esperados para ese dump y con las migraciones aplicadas (en la verificación del 2026-12-22 fueron 6 migraciones). El contenedor `gr-restore-test` se elimina siempre al finalizar; producción no se toca en ningún paso.

## 7. Monitoreo y alertas

El repositorio incluye [`.github/workflows/uptime.yml`](../.github/workflows/uptime.yml), que corre **fuera de la instancia OCI** (runner `ubuntu-latest` de GitHub Actions), por lo que sigue funcionando aunque el host esté caído:

- Se ejecuta cada **10 minutos** (`cron: '*/10 * * * *'`) y también se puede disparar a mano con `workflow_dispatch`.
- Comprueba `https://gestionaturuta.duckdns.org/` (que responda el HTML de la app), `/health` (exactamente `{"status":"ok"}`), `/ready` (exactamente `{"status":"ready"}`), `/login` (HTML con título y su asset JavaScript construido accesible) y `POST /auth/login` con credenciales de sonda inválidas (exactamente `401` con `{"error":{"message":"Invalid credentials"}}`, sin usar secretos reales).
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
```

## 9. Rollback e incidentes

- **Aplicación:** vuelve `app/` a un commit anterior con `git archive` y ejecuta `/usr/local/bin/docker-compose -f compose.yml up -d --build`; mantén `config/backend.conf`. Verifica `/health`, `/ready`, `/login` y `/trips` sin sesión (`401`).
- **Caddy interno:** restaura el `docker/Caddyfile` anterior, valida y recarga (o reconstruye/recrea si el archivo está en la imagen). Comprueba `/login` y que `/trips` sin sesión siga devolviendo `401`.
- **Caddy externo:** si el problema viene del bloque proxy, quita el bloque de `gestionaturuta.duckdns.org` y recarga ese Caddy; confirma que `bimbambuy.duckdns.org` sigue respondiendo y revisa los logs de TLS/proxy.
- **Emergencia de sesiones:** si necesitas expulsar a todos los usuarios, rota `AUTH_SESSION_SECRET` y recrea la API (sección 4). Si olvidaste la contraseña, genera un `AUTH_PASSWORD_HASH` nuevo y recrea.
- **Base de datos:** las migraciones son forward-only. Si un despliegue deja datos o esquema incompatibles, restaura el último backup verificado en una base **nueva** (o en producción solo con ventana de mantenimiento y backup previo del estado actual), re-apunta `DATABASE_URL`, recrea la API y repite `/health` y `/ready`. Nunca restaures a ciegas sobre producción.
- **Si `/ready` falla pero `/health` responde:** el proceso está vivo pero la base o el TLS no responden; revisa `DATABASE_URL`, `DB_SSL_CA_PATH`, conectividad y logs antes de reiniciar o hacer rollback.

## 10. Reglas de seguridad y decisiones aceptadas

- El login y la sesión son de la aplicación: scrypt para contraseñas, comparación en tiempo constante, cookie `gestion_rutas_session` HMAC-SHA256 de 7 días (`HttpOnly`, `SameSite=Lax`, `Secure` en producción). Caddy no hace Basic Auth.
- El puerto de la API (`3000`) no se publica en el host, en OCI ni en el firewall; solo el Caddy externo expone `80`/`443`. La API no recibe CORS wildcard.
- El rate limit de 60 eventos/minuto por IP se aplica en el Caddy interno, con `trusted_proxies` para tomar la IP real del cliente; no se agrega limitador en Express.
- `config/backend.conf` (600), dumps en `backups/` (700), contraseñas y secretos reales nunca van a Git; los archivos del repo solo usan placeholders de ejemplo.
- No se despliega `npm run e2e:server` ni se expone `/__e2e/*` en producción; Caddy solo proxea las rutas de API listadas.
- Una sola instancia y un solo conductor: no hay paginación en la API ni coordinación multi-instancia; conviene revisar agregados/paginación si el volumen supera aproximadamente 500 fletes o 2.000 gastos, o si una pantalla tarda más de 100 ms en renderizar.
- Los archivos `deploy/Caddyfile`, `deploy/caddy.env.example` y `deploy/gestion-rutas-api.service` quedan como plantillas/legado del plan de host y no se usan en el despliegue actual.
