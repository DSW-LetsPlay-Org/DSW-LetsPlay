# AGENTS.md — apps/backend

Aplican también las reglas de `/AGENTS.md`. Este archivo añade las específicas del servidor.

## Stack y módulos
- Express 5 y Prisma (`@prisma/client`, `prisma/schema.prisma`), con CommonJS (`require` y `module.exports`). No cambies a ESM sin aprobación.

## Capas
- `routes/`: solo HTTP. Valida la entrada, llama al repositorio y responde.
- `repositories/`: todas las consultas a la base, con Prisma Client API.
- `db/prisma.js`: la única conexión a PostgreSQL (`createPrismaClient`) y el helper `caseInsensitiveEquals`.

## Base de datos
- Consulta siempre con Prisma Client API (`findMany`, `create`, `upsert`, `$transaction`…). No escribas SQL.
- Excepción aprobada: `SELECT ... FOR UPDATE` con `tx.$queryRaw` en plantilla etiquetada (`userPairLock.js`, `updatePrivacy`). Nunca concatenes entrada del usuario en SQL crudo.
- Igualdad sin distinguir mayúsculas: usa `caseInsensitiveEquals`. Prisma la compila a `ILIKE`, donde `_` y `%` son comodines.
- Visibilidad y bloqueos: usa `visibilityFilters.js`, no repitas filtros.
- `GET /api/posts/user/:userId` aplica `buildVisibleAccountFilter`, `buildNotBlockedFilter` y `buildPublicCommunityConditions`: los posts de una cuenta privada solo se devuelven a su dueño y a sus seguidores aceptados, y los de comunidades privadas no se devuelven.
- La búsqueda global (`/api/search`) solo expone la identidad pública de cuentas privadas; no devuelve su biografía ni conteos.
- `/api/search` acepta `genre`, `platform`, `accountVisibility` y `communityVisibility`. `genre` y `platform` pueden repetirse (varios géneros/plataformas) y aplican solo a videojuegos; `accountVisibility` aplica a usuarios; `communityVisibility` a comunidades. Las igualdades exactas usan `caseInsensitiveEquals`, los conteos usan los mismos filtros y `q` puede ir vacío si hay al menos un filtro. Sin texto, solo se consultan los grupos con un filtro activo.
- El esquema vive en `prisma/schema.prisma` y se genera con `db pull` desde la base de `database/`. No uses `prisma migrate`: las migraciones son de `database/`.
- Las imágenes de publicaciones se guardan en disco local en `apps/backend/uploads/posts/`, no en PostgreSQL. La base solo guarda la ruta.
- El nombre del archivo es `<uuid_de_la_publicación>-<fecha_utc>-<sufijo>.<ext>`; el uuid lo genera el cliente al abrir el modal y el backend lo valida.
- La edición de una publicación (`PATCH /api/posts/:postId`) solo la permite el autor, con la publicación activa y dentro de una ventana deslizante de 15 minutos desde `created_at` o `updated_at`. La ventana se reinicia en cada edición. Las imágenes se reemplazan por la lista enviada, nunca se acumulan.
- No guardes binarios en PostgreSQL. Los uploads validan el tipo por magic bytes.

## Entrada y archivos
- Valida `body`, `params` y `query` antes de usarlos.
- `/uploads` valida el tipo de archivo por magic bytes. Mantén esa validación.

## Moderación de contenido
- Toda superficie que escriba texto de usuario pasa por `src/moderation/contentModerator.js` (`analyzeContent`).
- El contenido bloqueado se rechaza con HTTP `400` y `errorKey: "inappropriateContent"` sin persistir ni revelar el término; usa `src/moderation/moderationGuard.js`.
- El contenido sospechoso se guarda y crea un reporte `[AUTO-MOD]`, salvo en mensajes privados.
- `GET /api/reports/priority` exige sesión y permiso de moderación. Solo cuenta reportes sin resolver (`PENDING` e `IN_REVIEW`), agrupa por publicación reportada (`contentType=POST`) o por cuenta atribuida (`contentType=USER`, que incluye los reportes a sus publicaciones y comentarios) y ordena por cantidad de usuarios distintos. Los reportes `[AUTO-MOD]` suman al total pero no al conteo de usuarios distintos. Reutiliza `findReportedContentById` y `resolveReportedContent`; no aplica sanciones.
- `POST /api/reports/:id/remove-content` no elimina de inmediato: marca el reporte `ATTENDED`, fija `Report.removal_scheduled_at` a 24 h y crea una fila en `UserNotifications` (`REMOVAL_SCHEDULED`) para el autor. Solo aplica a `POST` (incluye LFG) y `COMMENT`; en `USER` se atiende sin programar.
- La eliminación programada se ejecuta de forma perezosa: `findReceivedReports` y `findReceivedReport` ejecutan antes las eliminaciones vencidas de la cuenta (`applyDueRemovals`). No hay job en segundo plano.
- `GET /api/reports/received` y `GET /api/reports/received/:id` devuelven solo reportes sobre contenido de la cuenta (publicaciones, LFG, comentarios y su propia cuenta) y nunca exponen `id_reporter`. Un reporte ajeno responde 404.
- `POST /api/reports/received/:id/appeals` acepta una apelación por reporte (`UNJUST` o `MISTAKE`, mensaje de 1 a 1000 caracteres). Responde 404 si el reporte no es de la cuenta y 409 si está `CLOSED` o ya tiene apelación. Crear la apelación cancela la eliminación programada.
- `GET /api/reports/appeals` y `PATCH /api/reports/appeals/:id` exigen permiso de moderación. Solo revisan apelaciones `PENDING`; la revisión no restaura contenido eliminado.

## Errores
- Las rutas `async` envuelven su lógica en try/catch y llaman a `next(error)`.
- Existe un único middleware de errores al final de la cadena. Responde con el código HTTP adecuado y un mensaje seguro.
- Nunca envíes `err.stack` ni detalles internos al cliente.
- Registra errores con `console.error`, sin datos sensibles.

## Configuración
- Las variables de entorno van en `.env` local, que no se versiona. Solo `.env.example` se versiona.
- La conexión se configura con `DATABASE_URL` (`postgresql://usuario:contraseña@host:puerto/base`).

## Pruebas
- `npm test` en `apps/backend/` (`node --test`, archivos en `tests/`).
- Todo endpoint nuevo o modificado necesita pruebas.
- Verifica el código de estado HTTP y la forma del cuerpo de la respuesta.
