# Despliegue de producción — Let's Play

Guía para levantar el backend de **Let's Play** con Docker Compose (`PostgreSQL 16` + `Node.js 22 / Express 5` + `Nginx 1.27`, con perfil opcional `tunnel` de Cloudflare) y desplegar el frontend React/Vite en **Vercel**.

## Despliegue rápido en 3 comandos

```bash
git clone https://github.com/gabosaurio12/DSW-LetsPlay.git && cd DSW-LetsPlay
cp .env.example .env   # edita .env y reemplaza los valores CHANGE_ME_*
docker compose up -d --build
```

Si quieres exponer el backend por **HTTPS al instante** mediante un Quick Tunnel de Cloudflare (sin abrir puertos en el router ni configurar certificados manualmente), arranca con el perfil `tunnel`:

```bash
docker compose --profile tunnel up -d --build
docker compose logs tunnel | grep -oE 'https://[a-zA-Z0-9-]+\.trycloudflare\.com' | head -n 1
```

Usa la URL HTTPS generada como `VITE_API_URL` en Vercel y añade la URL del frontend en Vercel a `CORS_ORIGIN` dentro de `.env`.

---

## Arquitectura

```text
Navegador (HTTPS)
   ├── Frontend SPA (Vercel: apps/frontend/)
   └── API + Swagger (/api/docs) + Uploads + WebSockets (/api, /uploads, /ws)
         └── Terminación TLS (Cloudflare Tunnel / perfil tunnel o VPS con proxy TLS)
               └── Nginx (127.0.0.1:8080 por defecto; bloquea rutas fuera de /api, /uploads, /ws y /health)
                     └── Backend Node 22 / Express 5 (red interna, puerto 3001, usuario no-root node)
                           ├── Volumen persistente: letsplay_uploads (/app/uploads)
                           └── PostgreSQL 16 (red interna, puerto 5432, 29 tablas y 19 enums)
                                 └── Volumen persistente: letsplay_pgdata
```

- Ni PostgreSQL (`5432`) ni el backend (`3001`) se exponen fuera de la red interna `letsplay_internal`.
- El arranque está ordenado por `healthcheck` (`postgres` → `backend` → `nginx` → `tunnel`).
- En el primer arranque con el volumen `letsplay_pgdata` vacío, `deploy/postgres/init-prod-db.sh` aplica `database/roles.sql`, rota la contraseña de `letsplay_admin`, deshabilita el inicio de sesión de los roles demo (`letsplay_guest` y `letsplay_user`), crea tablas y permisos (`tables.sql`, `permissions.sql`) y, si `SEED_DEMO_DATA=true`, aplica `seed.sql`.
- La documentación interactiva de la API (**Swagger UI / OpenAPI 3.0.3**) se sirve automáticamente en `/api/docs/` y `/api/openapi.json` a través del proxy `/api/` de Nginx.

---

## 1. Configurar variables de entorno

Copia la plantilla en la raíz del repositorio y rellena valores reales (`.env` está ignorado por git; nunca versiones credenciales reales):

```bash
cp .env.example .env
```

*(Si prefieres mantener un archivo dedicado como `deploy/.env.prod`, también ignorado por `deploy/.gitignore`, pasa `--env-file deploy/.env.prod -p letsplay-prod` en cada comando de `docker compose`.)*

Variables clave en `.env`:

| Variable | Descripción |
| :--- | :--- |
| `POSTGRES_DB` | Nombre de la base de datos (por defecto `letsplay`). |
| `POSTGRES_PASSWORD` | Contraseña fuerte del superusuario `postgres`. |
| `LETSPLAY_ADMIN_PASSWORD` | Contraseña fuerte del rol `letsplay_admin`. Usa caracteres seguros para URL (ej. `openssl rand -hex 24`). |
| `SEED_DEMO_DATA` | `true` para cargar `database/seed.sql` (catálogo de 146 videojuegos y datos demo) en la primera inicialización; `false` para esquema vacío. |
| `CORS_ORIGIN` | Orígenes HTTPS permitidos del frontend separados por coma, sin barra final ni `*` (ej. `https://tu-app.vercel.app`). |
| `COOKIE_SAME_SITE` | Usar `none` cuando el frontend (Vercel) y el backend estén en dominios distintos bajo HTTPS. El backend fuerza `Secure` automáticamente. |
| `MODERATOR_USERNAMES` | Lista opcional de respaldo (*fallback*) separada por coma. La autorización principal de moderación usa el rol persistido `"User".role` en PostgreSQL (`USER`, `MODERATOR`, `ADMIN`). |
| `NGINX_BIND_HOST` | Dirección de enlace del host para Nginx (`127.0.0.1` por defecto para no exponer HTTP sin cifrar fuera del host detrás de un proxy TLS o Cloudflare Tunnel; usa `0.0.0.0` solo si expones el puerto intencionalmente). |
| `NGINX_HTTP_PORT` | Puerto HTTP en el host (`8080` detrás de un túnel/proxy TLS, o `80` en un VPS dedicado). |

Valida la configuración antes de levantar el stack:

```bash
docker compose config >/dev/null
```

---

## 2. Levantar y verificar el stack Docker

Desde la raíz del repositorio:

```bash
docker compose up -d --build
```

Verifica que los contenedores queden en estado `healthy`:

```bash
docker compose ps
curl -fsS http://127.0.0.1:8080/health
curl -fsS http://127.0.0.1:8080/api/health
curl -fsS -o /dev/null -w "Swagger HTTP %{http_code}\n" http://127.0.0.1:8080/api/docs/
```

### Roles de moderación y administración en producción

Los roles se persisten en la columna `"User".role` de PostgreSQL (`USER`, `MODERATOR`, `ADMIN`):

1. Registra la cuenta inicial desde la interfaz web.
2. Promueve esa primera cuenta a `ADMIN` ejecutando contra el contenedor `postgres`:

```bash
docker compose exec postgres psql -U postgres -d letsplay \
  -c "UPDATE \"User\" SET role = 'ADMIN', updated_at = NOW() WHERE lower(username) = lower('<username>');"
```

3. A partir de ahí, desde `/admin` (o `/admin/moderation`) en la pestaña **Equipo y sanciones**, las cuentas `ADMIN` y `MODERATOR` pueden asignar/revocar el rol `MODERATOR` y aplicar o levantar suspensiones temporales (`1`, `3`, `7` o `30` días en la interfaz; `1` a `365` días en la API). Solo cuentas `ADMIN` pueden gestionar cuentas `ADMIN`. *(En desarrollo local con `apps/backend/scripts/` disponible, también existe `npm run grant-role -- <username> ADMIN`.)*

### Aplicar migraciones en un volumen existente sin perder datos

> Nota: `deploy/postgres/init-prod-db.sh` solo se ejecuta cuando el volumen `letsplay_pgdata` está vacío. `docker compose down -v` reinicializa desde cero pero **elimina todos los datos almacenados**.

Cuando el repositorio incorpora migraciones SQL nuevas en `database/migrations/` sobre una base ya en uso:

1. Aplica únicamente los archivos SQL nuevos contra el contenedor `postgres`:

```bash
docker compose exec -T postgres psql -v ON_ERROR_STOP=1 -U postgres -d letsplay < database/migrations/<archivo>.sql
docker compose exec postgres psql -v ON_ERROR_STOP=1 -U postgres -d letsplay \
  -c 'GRANT SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON ALL TABLES IN SCHEMA public TO letsplay_admin;'
```

2. Reconstruye y reinicia solo el servicio `backend` (el cliente Prisma se regenera durante el build multi-etapa de `deploy/backend.Dockerfile`):

```bash
docker compose up -d --build --no-deps backend
```

---

## 3. Exponer el backend por HTTPS

Las cookies de sesión con `SameSite=None; Secure`, las llamadas `fetch` desde un frontend HTTPS (evitando *mixed content*) y los WebSockets `wss://` requieren que el backend sea accesible mediante **HTTPS**.

### Opción A: Cloudflare Tunnel integrado (`--profile tunnel`)

Ideal para demos, pruebas o despliegues rápidos desde una máquina local sin abrir puertos en el router ni configurar certificados manualmente:

```bash
docker compose --profile tunnel up -d --build
docker compose logs tunnel | grep -oE 'https://[a-zA-Z0-9-]+\.trycloudflare\.com' | head -n 1
```

Cómo funciona:
- El contenedor `tunnel` (`cloudflare/cloudflared:latest`) abre una **conexión saliente cifrada** hacia Cloudflare y reenvía tráfico internamente hacia `http://nginx:80` dentro de `letsplay_internal` (sin exponer puertos entrantes en tu red).
- Termina TLS automáticamente, inyecta `X-Forwarded-Proto: https` y soporta HTTP (`/api`, `/uploads`, `/api/docs`) y WebSockets (`/ws/messages`).
- **Importante (Quick Tunnel):** la URL `https://<4-palabras>.trycloudflare.com` es efímera y **cambia si recreas el contenedor `tunnel` o reinicias el host**. Si solo actualizas el código del backend, usa `docker compose up -d --build --no-deps backend` para conservar intacta la misma URL del túnel.
- Para una URL fija permanente con Cloudflare, configura un **Named Tunnel** en Cloudflare Zero Trust apuntando a `http://127.0.0.1:8080`.

### Opción B: VPS con TLS (Caddy o Nginx + Certbot)

Para producción permanente sin depender de un túnel:
1. Levanta el stack **sin** `--profile tunnel` (`docker compose up -d --build`).
2. Mantén `NGINX_BIND_HOST=127.0.0.1` y `NGINX_HTTP_PORT=8080` para que el Nginx de Docker escuche solo en loopback.
3. Configura un proxy TLS frontal (por ejemplo Caddy con Let's Encrypt automático) para `api.tu-dominio.com` haciendo reverse proxy a `http://127.0.0.1:8080` con soporte de WebSockets y tamaño máximo de cuerpo de al menos `6m`.

---

## 4. Desplegar el frontend en Vercel

### Desde el panel web de Vercel
1. Importa el repositorio en Vercel.
2. Configura el proyecto:
   - **Root Directory:** `apps/frontend`
   - **Framework Preset:** `Vite`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
3. Añade la variable de entorno en Vercel (Production y Preview):
   - `VITE_API_URL=https://api.tu-dominio.com` (o la URL de tu túnel, sin barra `/` al final).
   - `VITE_WS_URL` es opcional: si se omite, el cliente deriva automáticamente `wss://...` a partir de `VITE_API_URL`.
4. Las rutas SPA (`/admin`, `/admin/moderation`, etc.) funcionan automáticamente gracias a `apps/frontend/vercel.json`, que redirige todas las rutas a `/index.html`.

### Desde Vercel CLI (cuando el proyecto ya tiene `Root Directory: apps/frontend`)
Ejecuta siempre desde la **raíz del repositorio** (no desde `apps/frontend/`, para no duplicar la ruta del *Root Directory*):

```bash
npx vercel link --yes --project <nombre-proyecto> --scope <tu-team>
printf '%s' 'https://api.tu-dominio.com' | npx vercel env add VITE_API_URL production --force
npx vercel deploy --prod --yes --build-env VITE_API_URL=https://api.tu-dominio.com
```

### Sincronizar CORS en el backend
Tras obtener la URL final de Vercel (ej. `https://tu-app.vercel.app`), añádela a `CORS_ORIGIN` en `.env` y recrea solo el servicio `backend`:

```bash
docker compose up -d --no-deps backend
```

---

## 5. Verificación rápida de producción

```bash
# Salud del servicio
curl -i https://api.tu-dominio.com/api/health

# Documentación interactiva Swagger UI y esquema OpenAPI 3.0.3
curl -fsS -o /dev/null -w "Swagger UI -> HTTP %{http_code}\n" https://api.tu-dominio.com/api/docs/
curl -fsS https://api.tu-dominio.com/api/openapi.json | head -c 300

# Catálogo de videojuegos (146 si SEED_DEMO_DATA=true)
curl -fsS https://api.tu-dominio.com/api/videogames | head -c 300

# Verificación CORS con credenciales
curl -i -H "Origin: https://tu-app.vercel.app" https://api.tu-dominio.com/api/health
```

La respuesta de verificación CORS debe incluir `Access-Control-Allow-Origin: https://tu-app.vercel.app` y `Access-Control-Allow-Credentials: true`.
