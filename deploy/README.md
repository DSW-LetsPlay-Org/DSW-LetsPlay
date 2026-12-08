# Despliegue de producción — Let's Play

Guía para levantar el backend de **Let's Play** con Docker Compose (`PostgreSQL 16` + `Node.js/Express` + `Nginx`, con perfil opcional `tunnel` de Cloudflare) y desplegar el frontend React/Vite en **Vercel**.

## Despliegue rápido en 3 comandos

```bash
git clone https://github.com/gabosaurio12/DSW-LetsPlay.git && cd DSW-LetsPlay
cp .env.example .env   # edita .env y reemplaza los valores CHANGE_ME_*
docker compose up -d --build
```

Si quieres exponer el backend por **HTTPS al instante** mediante un Quick Tunnel de Cloudflare (sin abrir puertos ni configurar certificados manualmente), arranca con el perfil `tunnel`:

```bash
docker compose --profile tunnel up -d --build
docker compose logs tunnel | grep -o 'https://[^ ]*trycloudflare.com'
```

Usa la URL HTTPS generada como `VITE_API_URL` en Vercel y añade la URL del frontend en Vercel a `CORS_ORIGIN` dentro de `.env`.

---

## Arquitectura

```text
Navegador (HTTPS)
   ├── Frontend SPA (Vercel: apps/frontend/)
   └── API + Uploads + WebSockets (/api, /uploads, /ws)
         └── Terminación TLS (Cloudflare Tunnel / perfil tunnel o VPS con proxy TLS)
               └── Nginx (127.0.0.1:8080 por defecto)
                     └── Backend Node 22 / Express (red interna, puerto 3001)
                           ├── Volumen persistente: letsplay_uploads (/app/uploads)
                           └── PostgreSQL 16 (red interna, puerto 5432)
                                 └── Volumen persistente: letsplay_pgdata
```

- Ni PostgreSQL (`5432`) ni el backend (`3001`) se exponen fuera de la red interna `letsplay_internal`.
- En el primer arranque con el volumen `letsplay_pgdata` vacío, `deploy/postgres/init-prod-db.sh` aplica `database/roles.sql`, rota la contraseña de `letsplay_admin`, deshabilita el inicio de sesión de los roles demo (`letsplay_guest` y `letsplay_user`), crea tablas y permisos (`tables.sql`, `permissions.sql`) y, si `SEED_DEMO_DATA=true`, aplica `seed.sql`.

---

## 1. Configurar variables de entorno

Copia la plantilla en la raíz del repositorio y rellena valores reales (`.env` está ignorado por git; nunca versiones credenciales reales):

```bash
cp .env.example .env
```

Variables clave en `.env`:

| Variable | Descripción |
| :--- | :--- |
| `POSTGRES_DB` | Nombre de la base de datos (por defecto `letsplay`). |
| `POSTGRES_PASSWORD` | Contraseña fuerte del superusuario `postgres`. |
| `LETSPLAY_ADMIN_PASSWORD` | Contraseña fuerte del rol `letsplay_admin`. Usa caracteres seguros para URL (ej. `openssl rand -hex 24`). |
| `SEED_DEMO_DATA` | `true` para cargar `database/seed.sql` (catálogo de 146 videojuegos y datos demo) en la primera inicialización; `false` para esquema vacío. |
| `CORS_ORIGIN` | Orígenes HTTPS permitidos del frontend separados por coma, sin barra final ni `*` (ej. `https://tu-app.vercel.app`). |
| `COOKIE_SAME_SITE` | Usar `none` cuando el frontend (Vercel) y el backend estén en dominios distintos bajo HTTPS. El backend fuerza `Secure` automáticamente. |
| `MODERATOR_USERNAMES` | Lista separada por coma de usuarios con permisos de moderación. |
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
```

> Nota: `deploy/postgres/init-prod-db.sh` solo se ejecuta cuando el volumen `letsplay_pgdata` está vacío. Para reinicializar desde cero es necesario detener el stack y borrar los volúmenes (`docker compose down -v`), lo cual elimina todos los datos almacenados.

---

## 3. Exponer el backend por HTTPS

Las cookies de sesión con `SameSite=None; Secure` y WebSockets `wss://` requieren que el backend sea accesible mediante **HTTPS**.

### Opción A: Cloudflare Tunnel integrado (`--profile tunnel`)

Ideal para demos, pruebas o despliegues rápidos sin abrir puertos:

```bash
docker compose --profile tunnel up -d --build
docker compose logs -f tunnel
```

El servicio `tunnel` (`cloudflare/cloudflared:latest`) se conecta directamente a `http://nginx:80` dentro de la red interna `letsplay_internal`, termina TLS automáticamente y reenvía tráfico HTTP y WebSockets (`/ws/messages`). Para un dominio propio fijo, configura un túnel nombrado en Cloudflare Zero Trust apuntando a `http://127.0.0.1:8080`.

### Opción B: VPS con TLS (Caddy o Nginx + Certbot)

1. Mantén `NGINX_BIND_HOST=127.0.0.1` y `NGINX_HTTP_PORT=8080` para que Nginx escuche solo en loopback cuando el proxy TLS corre en el mismo host.
2. Configura un proxy TLS frontal (por ejemplo Caddy con certificado automático de Let's Encrypt) para `api.tu-dominio.com` haciendo reverse proxy a `127.0.0.1:8080` con soporte de WebSockets y tamaño máximo de cuerpo de al menos `6m`.

---

## 4. Desplegar el frontend en Vercel

1. Importa el repositorio en Vercel.
2. Configura el proyecto:
   - **Root Directory:** `apps/frontend`
   - **Framework Preset:** `Vite`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
3. Añade la variable de entorno en Vercel (Production y Preview si aplica):
   - `VITE_API_URL=https://api.tu-dominio.com` (sin barra `/` al final).
   - `VITE_WS_URL` es opcional: si se omite, el cliente deriva automáticamente `wss://api.tu-dominio.com` a partir de `VITE_API_URL`.
4. Las rutas SPA funcionan automáticamente gracias a `apps/frontend/vercel.json`, que redirige todas las rutas a `/index.html`.
5. Tras obtener la URL final de Vercel (ej. `https://tu-app.vercel.app`), añádela a `CORS_ORIGIN` en `.env` y recrea el servicio `backend`:

```bash
docker compose up -d backend
```

---

## 5. Verificación rápida de producción

```bash
# Salud del servicio
curl -i https://api.tu-dominio.com/api/health

# Catálogo de videojuegos (146 si SEED_DEMO_DATA=true)
curl -fsS https://api.tu-dominio.com/api/videogames | head -c 300

# Verificación CORS con credenciales
curl -i -H "Origin: https://tu-app.vercel.app" https://api.tu-dominio.com/api/health
```

La respuesta debe incluir `Access-Control-Allow-Origin: https://tu-app.vercel.app` y `Access-Control-Allow-Credentials: true`.
