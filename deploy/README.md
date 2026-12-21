# Runbook de despliegue — Gestión de rutas

Guía operativa para el despliegue privado de un solo conductor en Oracle Cloud Infrastructure (OCI) con **Caddy + DuckDNS + systemd**. El backend Express escucha solo en loopback (`127.0.0.1:3000`); Caddy es el único borde público, con HTTPS automático y Basic Auth. Los archivos de despliegue viven en `deploy/`:

- `deploy/Caddyfile`: sitio HTTPS, Basic Auth, proxy de API, SPA fallback, caché, compresión, límite de cuerpo y cabeceras de seguridad.
- `deploy/gestion-rutas-api.service`: unidad systemd no root para la API.
- `deploy/backend.env.example`: variables del backend (placeholders, sin secretos reales).
- `deploy/caddy.env.example`: variables de Caddy (placeholders, sin secretos reales).

> La documentación raíz (`README.md`, `Frontend/e2e/README.md`) y los conteos de pruebas se actualizan y enlazan en la tarea T6. Este documento es la referencia operativa de despliegue.

## 1. Prerrequisitos

- Instancia Linux en OCI con IP pública fija (o Elastic IP).
- **Node.js >= 22.22.0** y npm (`node --version`).
- **Caddy >= 2.10** (el `Caddyfile` usa la directiva `request_body` y `basic_auth`).
- Cliente PostgreSQL para backups/restauraciones: `pg_dump`, `pg_restore` y `psql` (`postgresql-client`).
- Un subdominio **DuckDNS** (por ejemplo `tu-dominio.duckdns.org`) con registro A apuntando al IP público de la instancia.
- Base PostgreSQL gestionada (Supabase u otro proveedor) con credenciales de producción guardadas fuera del repositorio.

## 2. Layout y usuario de servicio

Estructura esperada:

```text
/srv/gestion-rutas/
  Backend/              # código, dist/ y node_modules/ del backend
  Frontend/             # código y dist/ compilado del frontend
  deploy/               # Caddyfile, unidad systemd y plantillas de entorno (sin secretos)
```

```bash
sudo useradd --system --home /srv/gestion-rutas --shell /usr/sbin/nologin gestion-rutas || true
sudo mkdir -p /srv/gestion-rutas /etc/gestion-rutas /var/backups/gestion-rutas
sudo chown -R gestion-rutas:gestion-rutas /srv/gestion-rutas
sudo chmod 750 /srv/gestion-rutas /etc/gestion-rutas /var/backups/gestion-rutas
sudo usermod -aG gestion-rutas caddy
```

El código y los builds pueden ser propiedad de `gestion-rutas`; los archivos de entorno con secretos van en `/etc` con permisos restringidos (`backend.env` `root:root 600`, `caddy.env` `root:caddy 640`). No copies secretos dentro de `/srv/gestion-rutas`.

## 3. Instalar y compilar frontend y backend

```bash
cd /srv/gestion-rutas
# Clonar o actualizar el repositorio en /srv/gestion-rutas (git clone/pull)

cd /srv/gestion-rutas/Frontend
npm ci
npm run build

cd /srv/gestion-rutas/Backend
npm ci
npm run typecheck
npm run build
```

El backend compilado queda en `/srv/gestion-rutas/Backend/dist/server.js` (sin source maps ni declaraciones). `npm run db:migrate` y `npm run db:check` usan `tsx` (devDependency): no ejecutes `npm prune --omit=dev` si necesitas correr esos comandos después; si se poda, reinstala dependencias antes de migrar o comprobar.

## 4. Variables de entorno del backend

```bash
sudo cp /srv/gestion-rutas/deploy/backend.env.example /etc/gestion-rutas/backend.env
sudo chown root:root /etc/gestion-rutas/backend.env
sudo chmod 600 /etc/gestion-rutas/backend.env
sudo editor /etc/gestion-rutas/backend.env
```

Reemplaza el placeholder de `DATABASE_URL` con la conexión real y mantén `sslmode=require` o `sslmode=verify-full` (en producción el arranque rechaza ausente, `disable`, `prefer` o `allow`). Valores relevantes:

- `NODE_ENV=production`
- `HOST=127.0.0.1` (nunca `0.0.0.0`)
- `PORT=3000`
- `DATABASE_URL=...?...sslmode=require` (sin credenciales reales en git)
- `DB_POOL_MAX`, `DB_CONNECT_TIMEOUT_SECONDS`, `DB_IDLE_TIMEOUT_SECONDS`, `DB_QUERY_TIMEOUT_SECONDS`, `DB_MAX_LIFETIME_SECONDS`
- `SHUTDOWN_DRAIN_MS=10000` y `READINESS_TIMEOUT_MS=2000`

Si pegas valores con caracteres especiales, déjalos entre comillas simples para poder sourcear el archivo en comandos puntuales; systemd quita las comillas. Para migraciones y `pg_dump`/`pg_restore`, usa una conexión directa o session/direct (puerto 5432) si el transaction pooler (6543) de Supabase no soporta esas operaciones. El cliente de la app usa `prepare:false`, compatible con pooler.

## 5. Configurar Caddy y Basic Auth

```bash
sudo cp /srv/gestion-rutas/deploy/caddy.env.example /etc/caddy/caddy.env
sudo chown root:caddy /etc/caddy/caddy.env
sudo chmod 640 /etc/caddy/caddy.env
```

Genera el hash bcrypt de la contraseña del único conductor:

```bash
caddy hash-password --plaintext 'TU_CONTRASENA_LARGA'
```

Copia el resultado (`$2a$...` o `$2b$...`) en `BASIC_AUTH_HASH` dentro de `/etc/caddy/caddy.env` y define `APP_DOMAIN` con el dominio DuckDNS. No guardes la contraseña en texto plano ni el hash real en el repositorio. Las variables del `Caddyfile` son:

| Variable | Uso |
| --- | --- |
| `APP_DOMAIN` | Dirección del sitio; Caddy obtiene el certificado HTTPS automáticamente (DuckDNS debe resolver al IP público). |
| `BASIC_AUTH_USER` | Usuario de Basic Auth en el borde. |
| `BASIC_AUTH_HASH` | Hash bcrypt generado con `caddy hash-password`. |

Instala el `Caddyfile` y asegúrate de que el servicio Caddy cargue `/etc/caddy/caddy.env`:

```bash
sudo cp /srv/gestion-rutas/deploy/Caddyfile /etc/caddy/Caddyfile
# Verificar que la unidad de Caddy incluya el archivo de entorno:
systemctl cat caddy | grep -i EnvironmentFile

# Si no aparece, crear un drop-in:
sudo systemctl edit caddy
# [Service]
# EnvironmentFile=/etc/caddy/caddy.env

sudo caddy validate --config /etc/caddy/Caddyfile --envfile /etc/caddy/caddy.env
sudo systemctl enable --now caddy
sudo systemctl reload caddy
```

Si tu paquete de Caddy no acepta `--envfile`, exporta las tres variables en la shell antes de `caddy validate` o confía en el `EnvironmentFile` del drop-in y recarga el servicio. El borde aplica:

- HTTPS automático y cabeceras HSTS, `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy` y CSP compatible con los assets de Vite/React/PrimeReact.
- Basic Auth y `header_up -Authorization`, por lo que la API nunca recibe la credencial Basic.
- Proxy solo para `/trips`, `/trips/*`, `/expenses`, `/expenses/*`, `/health` y `/ready` hacia `127.0.0.1:3000`; el puerto 3000 no se publica.
- Límite de cuerpo de `100kb`, igual que `express.json`.
- SPA fallback (`try_files {path} /index.html`), `encode zstd gzip`, caché inmutable para `/assets/*`, caché moderada para `/fonts/*` y favicon, y `no-cache` para `index.html` (incluido el fallback SPA).

## 6. Instalar y operar el servicio systemd

```bash
sudo cp /srv/gestion-rutas/deploy/gestion-rutas-api.service /etc/systemd/system/gestion-rutas-api.service
sudo systemctl daemon-reload
sudo systemctl enable --now gestion-rutas-api
sudo systemctl status gestion-rutas-api --no-pager
```

La unidad corre como usuario no root `gestion-rutas`, con `WorkingDirectory=/srv/gestion-rutas/Backend`, `EnvironmentFile=/etc/gestion-rutas/backend.env`, `ExecStart=/usr/bin/node dist/server.js`, `Restart=on-failure`, `KillSignal=SIGTERM`, `TimeoutStopSec=20s` (mayor que el drenado de 10 s más el cierre de base) y logs a journal.

Para aplicar cambios de código o configuración:

```bash
cd /srv/gestion-rutas && git pull
cd /srv/gestion-rutas/Frontend && npm ci && npm run build
cd /srv/gestion-rutas/Backend && npm ci && npm run build
# Si cambió el Caddyfile o caddy.env:
sudo systemctl reload caddy
sudo systemctl restart gestion-rutas-api
```

## 7. Firewall y red

Abre solo **80/tcp**, **443/tcp** y SSH restringido a tu IP administrativa, tanto en la Security List de OCI como en el firewall del host. No abras `3000`.

```bash
sudo ufw default deny incoming
sudo ufw allow from TU_IP_ADMIN to any port 22 proto tcp
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw enable
```

El backend debe seguir en `HOST=127.0.0.1`; Caddy es el único proceso que escucha en interfaces públicas. DuckDNS debe apuntar al IP público para que Caddy emita/renueve el certificado (mantén 80 y 443 abiertos para ACME).

## 8. Orden de migración y despliegue

Aplica siempre este orden:

1. **Backup** de la base antes de tocar el esquema (ver sección 10).
2. **Build** de frontend y backend (`npm ci && npm run build`).
3. **Migración** con el runner SQL idempotente de Drizzle (`db:migrate` aplica solo pendientes; repetirlo no rompe nada).
4. **Reiniciar** el servicio de API.
5. **Verificar** `/health` y `/ready`.

```bash
# 3. Migrar con el entorno de producción (ejecutar como root para leer /etc/gestion-rutas/backend.env)
sudo bash -c 'set -a; . /etc/gestion-rutas/backend.env; set +a; cd /srv/gestion-rutas/Backend && npm run db:migrate'

# 4. Reiniciar la API
sudo systemctl restart gestion-rutas-api

# 5. Comprobar liveness y readiness en loopback
curl -fsS http://127.0.0.1:3000/health
curl -fsS http://127.0.0.1:3000/ready

# Comprobación externa con Basic Auth
curl -fsS -u "$BASIC_AUTH_USER:$BASIC_AUTH_PASSWORD" "https://$APP_DOMAIN/health"
```

`/health` es liveness (200 `{ "status": "ok" }`) y `/ready` consulta PostgreSQL con timeout (200 `{ "status": "ready" }` o 503 `{ "status": "not ready" }`). Si `/ready` falla, revisa logs y conectividad a la base antes de continuar.

## 9. Logs y monitoreo

```bash
# API en tiempo real y últimas líneas
journalctl -u gestion-rutas-api -f
journalctl -u gestion-rutas-api -n 200 --no-pager

# Errores estructurados (JSON con timestamp, level, requestId, method, route, status y resumen allowlisted)
journalctl -u gestion-rutas-api -o cat | grep '"level":"error"'

# Caddy (errores de TLS, proxy y acceso)
journalctl -u caddy -f
journalctl -u caddy -n 200 --no-pager

# Estado y reinicios del servicio
systemctl status gestion-rutas-api --no-pager
```

Cada respuesta de API incluye `X-Request-Id`; úsalo para correlacionar un error del navegador con su línea JSON en journal. Los errores no manejados nunca registran mensaje crudo, stack, query, parámetros, body ni `DATABASE_URL`, solo campos allowlisted. Monitorea periódicamente:

- `curl -fsS http://127.0.0.1:3000/health` y `/ready` (o el endpoint externo con Basic Auth).
- `systemctl is-active gestion-rutas-api` y `journalctl` por errores repetidos.
- Espacio en disco y éxito/antigüedad de los backups.
- Renovación del certificado de Caddy (`journalctl -u caddy`).

## 10. Backup y drill de restauración

Usa una conexión directa o session/direct para `pg_dump`/`pg_restore`; evita el transaction pooler para estas operaciones. Guarda copias fuera de la instancia (por ejemplo OCI Object Storage) con retención definida.

```bash
sudo bash -c 'set -a; . /etc/gestion-rutas/backend.env; set +a; \
  pg_dump -Fc "$DATABASE_URL" -f "/var/backups/gestion-rutas/backup-$(date +%F-%H%M).dump"'

# Verificar que el dump es legible
pg_restore --list /var/backups/gestion-rutas/backup-FECHA-HORA.dump >/dev/null
```

Drill de restauración (siempre sobre una base temporal/staging, nunca pisando producción):

```bash
# Crear una base temporal en el proveedor y definir su URL de conexión directa
export RESTORE_URL='postgresql://USUARIO:CONTRASENA@HOST:5432/gestion_rutas_restore?sslmode=require'

pg_restore --clean --if-exists --no-owner --no-privileges \
  -d "$RESTORE_URL" /var/backups/gestion-rutas/backup-FECHA-HORA.dump

# Smoke SQL
psql "$RESTORE_URL" -c 'select count(*) from trips;' \
  -c 'select count(*) from expenses;' \
  -c 'select count(*) from fuel_loads;' \
  -c 'select count(*) from advances;'

# Smoke de aplicación contra la base restaurada en un puerto loopback alterno
sudo bash -c 'set -a; . /etc/gestion-rutas/backend.env; set +a; \
  cd /srv/gestion-rutas/Backend && \
  DATABASE_URL="$RESTORE_URL" HOST=127.0.0.1 PORT=3100 node dist/server.js' &
curl -fsS http://127.0.0.1:3100/health
curl -fsS http://127.0.0.1:3100/ready
curl -fsS http://127.0.0.1:3100/trips | head -c 200
# Detener el proceso temporal y eliminar la base de prueba al terminar
```

Registra fecha, archivo, duración y resultado del drill. Un backup no verificado no cuenta como respaldo válido.

## 11. Rollback

Las migraciones Drizzle son **forward-only**: no edites migraciones ya aplicadas ni ejecutes `DROP` manuales en caliente. Ante un despliegue defectuoso:

- Si el problema es de aplicación, vuelve al commit/build anterior y reinicia la API manteniendo el esquema migrado; corrige hacia adelante si el esquema es compatible.
- Si una migración dejó datos o esquema incompatibles, la vía segura es restaurar el último backup verificado en una base nueva (o en la base de producción solo con ventana de mantenimiento y backup previo), re-apuntar `DATABASE_URL`, reiniciar y repetir los checks `/health` y `/ready`.
- Nunca restaures "a ciegas" sobre producción sin backup del estado actual y sin confirmar que el dump corresponde al punto previo deseado.

## 12. Reglas de seguridad y alcance

- **Nunca** despliegues `npm run e2e:server` ni expongas `/__e2e/reset` en producción. systemd ejecuta únicamente `dist/server.js`; Caddy solo hace proxy de las rutas de API listadas y no de `/__e2e/*`.
- Nunca expongas el puerto `3000` en OCI, firewall ni Caddy; el backend debe permanecer en `127.0.0.1`.
- No guardes `backend.env`, `caddy.env`, hashes bcrypt reales ni `DATABASE_URL` en git; usa solo los `.example` con placeholders.
- Mantén Basic Auth y TLS en Caddy; no agregues CORS wildcard en la API.

## 13. Decisiones y tradeoffs aceptados

- **Sin rate limiter en Express**: el despliegue es privado de un solo conductor detrás de Caddy con TLS y Basic Auth, y el backend no está expuesto. Si el servicio se vuelve público, agrega limitación de tasa en Caddy o en OCI WAF antes de abrirlo; no se añade dependencia de rate limiting en la API.
- **Sin paginación en el servidor**: el volumen de un solo conductor es acotado; los índices por `(trip_id, position)` en `expenses`, `fuel_loads` y `advances`, además de `expenses(position)`, mantienen las consultas simples. Revisar si el volumen crece o aparece más de un usuario.
- **TLS del pooler de Supabase**: producción exige `sslmode=require` o `verify-full`; `require` cifra la conexión sin validar el certificado. Antes de exigir `verify-full` en producción, pruébalo en staging con el certificado/CA correspondiente y confirma que el pooler lo soporta. El cliente usa `prepare:false` para compatibilidad con pooler.
- **Una sola instancia**: el despliegue asume un único proceso Node y un único conductor; no hay coordinación multi-instancia ni colas externas.

## 14. CI

El repositorio incluye `.github/workflows/ci.yml` con tres jobs en Node 22: frontend (`npm ci`, typecheck, lint, test:unit, build), backend con PostgreSQL 16 local (typecheck, build, `db:migrate` dos veces para probar idempotencia, `db:check`, `npm test`) y E2E con PostgreSQL 16 local, Chromium y `PLAYWRIGHT_WORKERS=2`. CI usa solo `DATABASE_URL` local y nunca secretos de Supabase/producción; sube artefactos de Playwright si el job E2E falla.
