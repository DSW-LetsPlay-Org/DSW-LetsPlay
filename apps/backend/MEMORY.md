# MEMORY.md — apps/backend

Memoria del servidor. Reglas en `AGENTS.md` de esta carpeta. Máximo ~50 líneas.

## Estado actual
- Publicaciones en el perfil de otra cuenta (2026-12-08, sin commit, rama `fix/other-proile-posts`): `buildVisibleAuthorPostWhere` ahora extiende `buildVisibleAccountFilter(viewerId)` junto a `buildNotBlockedFilter`, así que los posts de una cuenta privada solo se devuelven a su dueño y a sus seguidores aceptados. Se mantiene `buildPublicCommunityConditions` (los posts de comunidades privadas no se listan) y sin paginación. Pruebas nuevas: `findPostsByUserId` en `tests/postRepository.test.js` (filtro de cuenta visible, sin viewer, bloqueos, comunidades, orden y mapeo) y 401 sin sesión en `tests/postsRouter.test.js`. Suite: 447/447.
- Migración a Prisma completa (2026-11-28, commits en `refactor/quality-fixes`): los 10 repositorios usan Prisma Client. `pg` y `db/pool.js` se eliminaron. Suite: 203/203.
- Verificado contra la base real: 32 comprobaciones de repositorios (seguimientos, bloqueos y mensajes) y 39 peticiones HTTP comparadas con la versión anterior (`aac7806`), sin diferencias. Las cuentas y datos de prueba se borraron.
- Follows públicos: implementados en `bcc8e43`; APIs documentadas en código.
- Privacidad y bloqueos (2026-11-27, sin commit): `GET/PATCH /api/me/privacy`, `GET/PATCH /api/users/me/follow-requests`, block/unblock y lista propia de bloqueados. `FollowRequests` almacena pendientes; `Follows` aceptados.
- Backend social bloquea por filas `User` en orden dentro de transacciones. Privacy y Follows/Blocks serializan el mismo par.
- LFG: si la cuenta aún no tiene juegos en `UserVideogames`, mostrar candidatos filtrados por disponibilidad/plataforma/horario, calculando afinidad sin peso de juego; si ya tiene biblioteca, exigir juegos compartidos. Motivo: la encuesta no llena la biblioteca.
- Auth real (fase 2, 2026-11-28, sin commit): `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/session`, `POST /api/auth/logout`. Archivos: `routes/authRouter.js`, `repositories/authRepository.js`, `auth/*` (hash, tokens, cookie, validación, limitador, middleware, política de moderación).
- Preferencias por cuenta: `GET` y `PUT /api/me/gamer-preferences` con `routes/gamerPreferencesRouter.js` y `repositories/gamerPreferencesRepository.js`. Catálogo y mapeo en `gamerPreferenceCatalog.js`.
- Moderación: `GET /api/reports`, `PATCH /api/reports/:id` y `POST /api/reports/:id/remove-content` exigen sesión y permiso. El permiso sale de `MODERATOR_USERNAMES` en `.env` (`auth/moderationPolicy.js`, `canModerate`): 401 sin sesión, 403 con sesión sin coincidencia y 200/actualización cuando el `username` está listado. Vacía por defecto.
- Dependencia nueva aprobada: `bcrypt` ^6.
- Mensajería (2026-11-28, sin commit): `GET /api/messages/conversations`, `GET /api/messages/users/:userId` (historial paginado, orden cronológico dentro de la página) y `POST /api/messages` (201; 403 si falta follow mutuo; 404 si el destinatario no es visible). Archivos: `routes/messagesRouter.js`, `repositories/messagesRepository.js`, `realtime/messageHub.js`.
- WebSocket `/ws/messages` (paquete `ws`): autentica con la cookie de sesión en el upgrade, exige `Origin` igual a `CORS_ORIGIN` y solo envía `message.created` a los dos participantes.
- Publicaciones (2026-11-30, sin commit): `POST /api/posts` (id del cliente, autor desde la sesión, texto opcional, hasta 3 imágenes, spoiler) y `GET /api/posts/user/:userId`. Archivos: `routes/postsRouter.js`, `repositories/postRepository.js`. Uploads: `POST /api/uploads/posts/:postId/image` exige sesión y nombra `uploads/posts/<uuid>-<utc>-<sufijo>.<ext>`.
- Publicaciones (2026-12-06): `addPostImagesAndGeneralPosts.sql` y `cascadePostDeletion.sql` aplicadas a la DB de desarrollo; cliente Prisma regenerado. Suite: 328/328. Al borrar una cuenta se borran sus posts, y con ellos comentarios, reacciones, encuesta, opciones y votos.
- Fotos de autor (2026-12-06): los posts y comentarios públicos devuelven `author_profile_photo_url` desde `User.profile_photo_url`. Sin migración: la columna ya existía. Suite 328/328.
- Edición de publicaciones (2026-12-06, sin commit): `PATCH /api/posts/:postId` edita texto, spoiler e imágenes. Ventana deslizante de 15 minutos desde `updated_at ?? created_at`; cada edición la reinicia vía `trg_post_updated_at`. 404 para ajeno/inexistente, 403 vencida, 400 vacía o imagen inválida. Suite: 357/357.
- Búsqueda global (2026-12-07, sin commit): `GET /api/search?q&type&limit&offset` con sesión; `routes/searchRouter.js` valida y `repositories/searchRepository.js` reutiliza `visibilityFilters` y `POST_SELECT`. Devuelve conteos y grupos `users/games/communities/posts`. Filtros: `genre`/`platform` repetibles (videojuegos), `accountVisibility` (usuarios) y `communityVisibility` (comunidades); `q` puede ir vacío si hay filtros. Suite: 412/412.
- Filtro de contenido sensible (2026-12-08, sin commit, rama `feat/messages-content-scan`): `analyzeContent` de `src/moderation/contentModerator.js` ahora también corre en `POST /api/messages`, `POST /api/posts` y `PATCH /api/posts/:postId`. El bloqueo responde `400` con `errorKey: "inappropriateContent"` sin persistir ni emitir `message.created`. Nuevo helper `src/moderation/moderationGuard.js` (`rejectBlockedContent`). `createPostsRouter` recibe `reportRepository` y crea reporte `[AUTO-MOD]` para contenido `FLAG`; los mensajes no crean reporte. Suite: 440/440.

## Decisiones (y por qué)
- 2026-12-08: el listado por usuario usa los mismos filtros de visibilidad que el feed. `buildVisibleAccountFilter` acepta la cuenta si es pública, si es la del espectador o si el espectador la sigue (`Follows`, no `FollowRequests`), así que una solicitud pendiente no da acceso a los posts.
- Prisma 6.19.3 y no 7.x: Prisma 7 genera TypeScript. Ejecutar la app en CommonJS exigiría un paso de `tsc`, que no fue aprobado. Migrar a 7 cuando haya build aprobado.
- Sin `prisma migrate`: el esquema se obtiene con `db pull` desde la base de `database/`, que sigue siendo la fuente de migraciones. Tras cambios en `database/`, repetir `db pull` y revisar el diff.
- Excepciones de SQL crudo aprobadas: solo `FOR UPDATE` (`userPairLock.js`, `updatePrivacy`). `SET LOCAL` no se usa en el backend.
- Las vistas `v_public_*` no se consultan: sus filtros (`status`, `type`) se replican en `where`. Así el rol `letsplay_guest`, que solo lee vistas, deja de funcionar. Se usa `letsplay_admin`.
- `listConversations` ordena por último mensaje en memoria, porque Prisma no ordena por agregados. Cargar todas las conversaciones visibles de una cuenta escala mal; si crece, aprobar una excepción de SQL crudo.
- `visibilityFilters.js` concentra visibilidad, bloqueos y `isBlockedBetween`. Sin viewer, los filtros devuelven la versión restrictiva (`undefined` en Prisma eliminaría el filtro).
- Contraseñas con `bcrypt`, 12 rondas. Máximo 72 bytes UTF-8: bcrypt ignora el resto, así que se rechaza en lugar de truncar.
- Sesión: token aleatorio de 32 bytes en cookie `letsplay_session` (`HttpOnly`, `SameSite=Lax`, `Secure` en producción, 7 días). Solo se guarda su SHA-256 en `ActiveSessions`.
- Login con límite de 10 fallos por identificador en 15 minutos (en memoria). Cuentas inexistentes también pasan por bcrypt para no revelar cuáles existen.
- Escrituras de `/api/auth`, `/api/me` y `/api/users` rechazan el encabezado `Origin` distinto de `CORS_ORIGIN`.
- Follows públicos: actor desde la cookie, nunca del body. Sin esquema nuevo; se usan `Follows` y `Blocks`. Perfil, listas y conteos ocultan cuentas bloqueadas en ambos sentidos. Repetir alta o baja es idempotente; la baja solo borra la relación saliente. Errores `{ error }`, salvo auth (`{ errorKey }`).
- El `INSERT ... SELECT` de Follows necesita `$1::uuid` y `$2::uuid`: sin casts, PostgreSQL infiere `text` y falla con `operator does not exist: uuid = text` (encontrado y corregido en prueba real).
- Privacidad: `User.is_private DEFAULT false`; conserva cuentas históricas como públicas. Cuenta privada muestra perfil mínimo a quien no sigue; listas y conteos privados para solicitantes no aprobados. Mantener requests pendientes al cambiar a pública; rechazo elimina y permite reintentar.
- Block: borrar follows/requests entrantes y salientes atómicamente. Unblock elimina solo el bloqueo. No restaurar relaciones.
- Preferencias: los IDs de la encuesta se guardan como etiquetas de LFG (`GENRE_LABELS`, `PLATFORM_LABELS`, `AVAILABILITY_LABELS`). Si una lista no tiene ninguna etiqueta conocida, `GET` devuelve `null` y la encuesta se vuelve a mostrar.

- 2026-12-06: las imágenes subidas viven en `apps/backend/uploads/` (resuelto como `../uploads` desde `src/app.js`). Antes `../../uploads` apuntaba a `apps/uploads`, fuera del backend. La carpeta está en `.gitignore`.
- 2026-12-06 feed: fuentes = seguidos + comunidades propias + comunidades públicas. Sin follows ni comunidades: posts de preferencias de la encuesta y, si no hay coincidencias, públicos generales. Orden cronológico (`created_at`, `id_post`) para ser determinista. Cursor opaco `<ISO>|<uuid>`. Privacidad con `buildVisibleAccountFilter`, bloqueos con `buildNotBlockedFilter`.
- 2026-12-06: la ventana de edición se ancla en `updated_at` porque `trg_post_updated_at` solo se dispara en `UPDATE` (en creación queda `NULL`). Las imágenes se reemplazan en una transacción (`deleteMany` + `create`); el repositorio acepta rutas ya guardadas (incluida la `image_url` legacy) además del patrón del post.
- 2026-12-07: los filtros de `/api/search` son contextuales. Géneros/plataformas se comparan con `caseInsensitiveEquals` dentro de un `OR` por grupo; la visibilidad usa `User.is_private` y `Communities.type`. Los conteos aplican los mismos filtros y `q` vacío solo se acepta si hay al menos un filtro. Sin texto, solo se consultan los grupos con un filtro activo (los demás devuelven 0 y listas vacías).
- 2026-12-08: el aviso de mensajes no leídos es solo del cliente (rama `feat/notifications`); no hay tablas, columnas ni endpoints de no leídos. `message.created` sigue siendo la única señal en tiempo real.
- 2026-12-08: en mensajes privados solo se bloquea (`BLOCK`); el contenido `FLAG` se entrega sin crear reporte, porque un reporte expondría la conversación a moderadores y `report_content_type` no tiene `MESSAGE`. El orden es formato → moderación → repositorio, así que un payload inválido sigue devolviendo su error de formato.

## Errores a evitar
- `postRepository.buildVisibleAuthorPostWhere` es el único listado de posts que necesita `buildVisibleAccountFilter` además de `buildNotBlockedFilter`: sin él, una sesión autenticada lee los posts de cuentas privadas ajenas.
- Cambiar `prisma/schema.prisma` y no ejecutar `prisma generate`: el cliente queda viejo y el error apunta al payload (`Argument User is missing`) en lugar de al cliente. Script: `npm run prisma:generate`.
- Con escrituras anidadas de Prisma (`PostImages: { create }`) usa relaciones (`User: { connect }`); no mezcles FKs escalares (`id_user`, `id_videogame`) con el input checked.
- El rol `letsplay_admin` no es dueño de las tablas y no puede hacer `ALTER TABLE`. Las migraciones se aplican como `postgres`: `docker exec -i letsplay psql -U postgres -d letsplay < archivo.sql`.
- Prisma compila `mode: "insensitive"` a `ILIKE`: `_` y `%` del usuario actúan como comodines. Usar `caseInsensitiveEquals` en igualdades. Las búsquedas `contains` conservan su comportamiento anterior.
- En `/api/search` escapa `%`, `_` y `\` antes de `contains` con `escapeLikePattern`: sin eso, los comodines del usuario alteran la búsqueda. Los perfiles privados solo devuelven identidad pública (sin `description`).
- En los filtros de género/plataforma no uses `contains`: son igualdades exactas con `caseInsensitiveEquals`. Para varios valores, agrupa un `OR` por filtro dentro de `AND`; no apliques un filtro a un grupo que no le corresponde.
- Un `update` o `delete` sin registro lanza `P2025`; el código de unicidad es `P2002` (no `23505`). `authRouter` usa `P2002`.
- En `PATCH /api/posts/:postId` la ruta no valida el uuid de cada imagen: el repositorio acepta las rutas ya guardadas (incluida `image_url` legacy). Si validas solo el patrón en la ruta, rechazas imágenes legacy al reeditar.
- `count()` devuelve número, no texto: `COUNT` de `pg` era string.
- `Videogames.genre` y `platform` están en inglés ("Tactical Shooter", "Xbox Series X|S"), no con las etiquetas de la encuesta. El mapeo vive en `feedRepository.js`; actualízalo si cambia el catálogo.
- `new Date(birthDate)` para `birth_date`; las rutas esperan `YYYY-MM-DD`, así que el repositorio lo convierte.
- `POST /api/videogames/:id/posts` toma `userId` del cuerpo y, sin él, escribe como el usuario demo. Es comportamiento previo; no lo cambies sin decidirlo.
- `.env` local usa `DATABASE_URL` con `letsplay_admin`. Con `letsplay_guest` no se puede leer `User` ni `ActiveSessions`. No versionar la contraseña.
- Ejecutar `npm test` tras cambios: la prueba de "Database connection lost" imprime un error a propósito.
- Un servidor de `:3001` iniciado antes de los cambios sigue con código viejo: reiniciarlo.
- No cambies patrones de `contentModerator.js` sin correr `tests/moderationEvaluation.test.js`: impone puertas de falsos positivos/negativos (`MAX_FPR`, `MAX_FNR`, `MIN_SEVERE_RECALL`) sobre un corpus de 70 casos.

## Próximos pasos
- Feed de inicio (2026-12-06, sin commit, rama `feat/feed-main-page`): `GET /api/feed?limit&cursor` con sesión. Archivos: `routes/feedRouter.js`, `repositories/feedRepository.js`. Suite: 373/373. Falta endpoint para unirse a comunidades; el botón "Unirse" del frontend está deshabilitado.
- Notificaciones y CU-31/32 (mute) siguen fuera del alcance.
- `POST /api/reports` aún toma `reporterId` del cuerpo; debe usar la sesión.
- Mensajería: el hub vive en un solo proceso (sin Redis ni broker). Una sesión revocada mantiene el socket abierto hasta cerrarse. Los eventos emitidos mientras el cliente está desconectado no se reenvían; el cliente solo se entera al recargar la página o con el siguiente evento.
- Alinear las etiquetas de horario de la encuesta con las de LFG (`Afternoons (16:00-19:00)` y similares) antes de producción.
- Las cuentas de la semilla tienen un hash placeholder que no es bcrypt válido; no pueden iniciar sesión.
- Migrar la foto de perfil a disco local (`uploads/`).
