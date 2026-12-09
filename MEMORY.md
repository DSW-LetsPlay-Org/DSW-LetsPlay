# MEMORY.md — Let's Play (raíz)

Memoria transversal entre sesiones. Máximo ~50 líneas. Memorias por carpeta: `apps/frontend/MEMORY.md`, `apps/backend/MEMORY.md`, `database/MEMORY.md`.

## Estado actual
- Publicaciones en el perfil de otra cuenta (2026-12-08, sin commit, rama `fix/other-proile-posts`): la pestaña "Publicaciones" de `pages/UserProfile.jsx` dejó de estar deshabilitada, es la activa por defecto y reutiliza `components/ProfilePosts` con `canEdit={false}`. `postRepository` ahora aplica `buildVisibleAccountFilter` en el listado por usuario. Suite backend 447/447; `lint` y `build` limpios; i18n 750 claves por idioma. Detalle en `apps/backend/MEMORY.md` y `apps/frontend/MEMORY.md`.
- Filtro de contenido sensible (2026-12-08, sin commit, rama `feat/messages-content-scan`): `POST /api/messages`, `POST /api/posts` y `PATCH /api/posts/:postId` pasan por el motor `contentModerator`. Lo severo (`BLOCK`, incluida `pedofilia`) se rechaza con `400` + `errorKey: "inappropriateContent"` sin persistir; lo sospechoso (`FLAG`) se guarda y crea reporte `[AUTO-MOD]` solo en publicaciones. Detalle en `apps/backend/MEMORY.md` y `apps/frontend/MEMORY.md`. Suite backend 440/440; `lint` y `build` limpios.
- Vista de configuración y preferencias (2026-12-08, sin commit): `pages/Settings.jsx` (Figma `78:989`) con privacidad y cuenta a la izquierda y preferencias de juego a la derecha. Se entra por el ítem "Configuración" de la barra lateral y por un botón junto a "Editar perfil". El perfil ya no muestra esas dos secciones. Detalle en `apps/frontend/MEMORY.md`.
- Feed de inicio (2026-12-06, sin commit, rama `feat/feed-main-page`): vista por defecto con publicaciones de seguidos y comunidades; sin seguidos ni comunidades, posts de la encuesta y luego generales. Scroll infinito. Detalle en `apps/backend/MEMORY.md` y `apps/frontend/MEMORY.md`.
- Búsqueda global / omnibox (2026-12-07, sin commit, rama `feat/omnibox-search-bar`): header con sugerencias agrupadas (`components/Omnibox`) y página `SearchResults`; `GET /api/search` devuelve conteos y hasta 4 grupos (usuarios, juegos, comunidades, publicaciones). Incluye filtros contextuales: géneros/plataformas (múltiples) solo para juegos, visibilidad de perfiles y de comunidades. No se persiste en `viewState`; recargar vuelve a `Feed`.
- `feat/posts-creation` (2026-11-30, sin commit): modal global "Crear publicación" (texto + hasta 3 imágenes + spoiler), borrador solo de texto en localStorage y feed propio en el perfil. Incluye `PostImages`, `Post.id_videogame` opcional, `POST /api/posts` y `GET /api/posts/user/:userId`.
- Avatares (2026-12-06, sin commit): toda referencia de usuario muestra la foto de perfil con iniciales de respaldo mediante `components/UserAvatar`. `author_profile_photo_url` es el nombre canónico en posts, comentarios y LFG. Composiciones usan el usuario de la sesión, no "LP".
- Edición de publicaciones (2026-12-06, sin commit): el autor edita texto, spoiler e imágenes durante 15 minutos desde la creación o la última edición (`PATCH /api/posts/:postId`); la ventana se reinicia al editar. Solo en el perfil propio y con badge "Editado". Sin migración; `Post.updated_at` ya existía. Publicar desde el perfil refresca solo la lista de posts (`postsReloadTick`, sin polling ni recarga completa).
- Migración del backend a Prisma 6 completa en `refactor/quality-fixes` (2026-11-28, commits por repositorio). Detalle en `apps/backend/MEMORY.md`. Sin push.
- Rama `feat/user-follows`; follows públicos están en `bcc8e43`. Fase actual de privacidad y bloqueos sin commit ni push.
- Fase privada: backend + frontend + migración aplicada. La DB de desarrollo tiene `User.is_private` y `FollowRequests` (verificado 2026-12-06).
- Nodos Figma `78:989`, `80:725` y `81:1051` inspeccionados con Chrome DevTools. No se auditó visualmente la implementación en ejecución.
- Mensajería privada (2026-11-28, sin commit): CU-33, CU-34 y CU-35 implementados en backend y frontend. Nodo Figma `75:639` (Mensajes / Conversaciones privadas) inspeccionado con Chrome DevTools. Pendiente la auditoría visual con `figma-parity` y la prueba en navegador con dos cuentas.
- Aviso de mensajes no leídos (2026-12-08, rama `feat/notifications`): punto en la barra lateral y en cada conversación de la bandeja; estado en memoria, sin backend ni persistencia. Detalle en `apps/frontend/MEMORY.md`.
- Tarjeta de notificaciones de mensajes (2026-12-08, rama `feat/notification-management`, sin commit): en la columna derecha de Configuración, con switch; preferencia por cuenta en `localStorage` que solo oculta el punto de la barra lateral. No existe en Figma `78:989` ni hay RF en `docs/`. Detalle en `apps/frontend/MEMORY.md`.
- Rama `main` al día con `origin/main` (2026-11-27). PR #11 (AGENTS/MEMORY por carpeta) y PR #12 (LFG) fusionados.
- Cambio sin commit el 2026-11-27: una línea nueva en `AGENTS.md` (Comentarios: priorizar no usar comentarios). Los commits los hace el usuario.
- Tarea Trello #48 (registro, login y logout) completada en frontend.
- Pendientes: #44 y #47 (`README.md`, `.env.example`) y #34 (modelo de presentación).
- Prototipos Figma: archivo `Let-s-Play` (`YJ7S6DSebM5cZkSKu7j7Ek`).
- Clave de Context7 rotada (2026-11-27). `opencode.json` ya no está en HEAD, pero sí quedó en el historial (commit `c55df8c`). No registrar claves en ningún archivo.
- `.routing/` y `.tickets/` no existen en el repo. Sus referencias se eliminaron de la memoria.
- `node_modules` y `dist` dejaron de estar versionados (2026-11-27, `git rm --cached`); ahora están en `.gitignore`.

## Decisiones (y por qué)
- 2026-12-08: el listado de posts por usuario (`GET /api/posts/user/:userId`) ahora filtra con `buildVisibleAccountFilter`, igual que feed, search y comentarios. Sin ese filtro, cualquier sesión autenticada podía leer los posts de una cuenta privada que no sigue; el hueco no se notaba porque la pestaña del perfil ajeno estaba deshabilitada. En el cliente, la cuenta privada sin follow aceptado muestra `privacy.privateProfile` en lugar de la lista y no monta `ProfilePosts` (sin claves i18n nuevas). Sin paginación: devuelve todos los posts activos visibles, como el perfil propio (decisión del usuario).
- 2026-12-08: el filtro de contenido sensible reutiliza el motor existente sin tocar sus patrones (las puertas de `tests/moderationEvaluation.test.js` lo prohíben). Los mensajes privados se bloquean pero no generan reportes automáticos: un reporte expondría la conversación a moderadores y `report_content_type` no tiene `MESSAGE`. No se registra el intento bloqueado ni se revisa contenido ya publicado. Fase 2 (censura y ban) queda pendiente y será con ban manual aplicado por un admin, porque `RN-23`, `RF-97` y `CU-18` prohíben sanciones automáticas.
- 2026-12-08: la vista de configuración mueve solo las preferencias de juego y privacidad/cuenta; "Datos del perfil" sigue en el perfil (el usuario lo decidió así, aunque Figma `78:989` los muestra juntos).
- 2026-12-08: se omiten el toggle "Looking to Play", "Modalidad preferida", "Cambiar contraseña" y "Eliminar cuenta" de Figma: `looking_to_play` y `preferred_style` existen en la base pero ningún endpoint los expone, y los otros dos no existen. YAGNI; quedan como ticket aparte.
- 2026-12-08: la preferencia de avisos de mensajes se guarda en `localStorage` por cuenta, no en backend (decisión del usuario): sin migración, sin endpoint y sin pruebas de servidor. Solo afecta al punto de la barra lateral; los puntos por conversación de la bandeja no cambian. Falta RF en `docs/` y la tarjeta en Figma `78:989`.
- 2026-12-08: las preferencias se siguen editando con la encuesta en modo edición, no con los campos de texto de Figma, para no cambiar la interacción. Aceptar una solicitud ya no incrementa el conteo de seguidores en vivo: el perfil lo vuelve a pedir al montarse.
- 2026-12-06: el inicio (vista por defecto) es el feed. Incluye posts de comunidades públicas aunque el usuario no pertenezca, para conectar con más personas (decisión del usuario). Cronológico y determinista.
- 2026-12-07: la búsqueda global no se guarda en `letsPlay.viewState`; el omnibox muestra sugerencias y abre una página de resultados. Las cuentas privadas aparecen solo con identidad pública (sin bio ni conteos).
- 2026-12-07: los filtros de búsqueda son contextuales (cada uno afecta solo a su grupo) y no se persisten. Los del omnibox se limpian al cerrarlo; los de `SearchResults` viven en `App` hasta limpiarlos o cerrar sesión. El cliente envía el conjunto completo para que los conteos no salten al cambiar de pestaña.
- 2026-11-06: estructura `apps/frontend` + `apps/backend` definitiva. Queda pendiente cerrar la nota de `src-client`/`src-server`.
- 2026-11-27: `docs/EstandarDeCodigo.md` (v1.1) es la fuente de verdad de estilo: 4 espacios, comillas dobles y punto y coma. Se adaptó al código: pruebas con `node:test`, errores con `console.error` (sin logger), sin Zod/Joi, carpetas de componente en PascalCase. El formato del código existente (2 espacios en varios JSX) se cambiará más adelante.
- 2026-11-27: AGENTS y MEMORY por carpeta, para no mezclar contexto de frontend, backend, docs y database.
- IDs canónicos RF-01…RF-136, CU-01…CU-51, RN-01…RN-30. Actores: Visitante, Usuario, Moderador, Administrador.
- Recomendaciones deterministas. LFG: 50% juegos, 30% plataformas, 20% horarios, más un toggle "Looking to play".
- 2026-11-30: las imágenes de publicaciones van a disco local (`uploads/posts/`). Nombre `<uuid_post>-<utc>-<sufijo>.<ext>`; la DB guarda solo la ruta. El uuid lo genera el cliente para poder nombrar antes de crear el post. `Post.id_videogame` es opcional para publicaciones generales.
- Sin dependencias nuevas ni pasos de build sin aprobación explícita. Aprobada `ws` ^8 (2026-11-28) solo para el canal de mensajes.
- 2026-11-28: Prisma aprobado para todo el backend, versión 6.19.3 (estable más reciente en CommonJS sin build). Prisma 7 genera TypeScript y exigiría `tsc`. Dos excepciones de SQL crudo aprobadas: `FOR UPDATE`. `DATABASE_URL` reemplaza a las variables `PG*`.
- 2026-11-28: mensajería en tiempo real por WebSocket (`/ws/messages`), sin polling. Enviar requiere follow mutuo si una de las dos cuentas es privada; si ninguna lo es, no se pide follow. Bloqueo en cualquier dirección impide leer y enviar. Mensajes de máximo 300 palabras; historial sin límite de retención, paginado. Cuenta eliminada: su conversación desaparece. La conversación se crea con el primer mensaje.
- Instrucción del usuario (2026-11-28): para abrir nodos de Figma usar el MCP de Chrome DevTools (`new_page` con la URL del nodo). Pendiente de mover a `AGENTS.md` con confirmación.
- 2026-11-27: cuentas públicas por defecto para conservar visibilidad histórica. `Follows` guarda relaciones aceptadas; `FollowRequests`, pendientes. Rechazar permite solicitar de nuevo. Hacer pública una cuenta no aprueba solicitudes pendientes.
- 2026-11-27: bloquear elimina follows y solicitudes en ambos sentidos dentro de una transacción; operaciones del mismo par bloquean ambas filas `User` en orden. Desbloquear no restaura relaciones.
- 2026-11-27: CU-31/32 (silenciar) quedan fuera. La fase añade privacidad y solicitudes ligadas al seguimiento. La implementación de CU-29/30 queda pendiente de cierre.
- 2026-11-27: LFG no debe exigir juegos compartidos cuando la cuenta aún no tiene biblioteca; mostrar afinidad por plataforma/horario hasta que agregue juegos. Autores de convocatorias LFG navegan a su perfil.
- 2026-11-28: `AGENTS.md` acepta `feat/*` y `feature/*`. La rama `refactor/quality-fixes` cumple la regla de `refactor/*`.

## Errores a evitar
- No quites `buildVisibleAccountFilter` de `buildVisibleAuthorPostWhere` (`apps/backend/src/repositories/postRepository.js`): es el único filtro de privacidad del listado de posts por usuario.
- Prioriza los docs numerados. Los sueltos antiguos duplican contenido.
- No uses links `file:///` en los docs.
- No asumas IDs antiguos ni tomes los docs 1.5 vacíos como completados.
- No fusiones `feat/gaming-survey` ni toques código, localStorage o `node_modules` sin aprobación.

## Próximos pasos
- Fase 2 del filtro de contenido (sin empezar): censurar el texto y banning manual de la cuenta emisora desde el panel de moderación. Requiere migración en `database/migrations/`, `db pull` + `prisma:generate`, distinguir `account_status` baneado de `401`, separar `pedofilia` del resto de `severe_inappropriate`, y enmendar `RN-23`, `RF-97`, `CU-18` y `NFR-PRI-004`. `tests/qaAdminPermissions.test.js` afirma hoy que los moderadores no mutan `User`.
- Ticket aparte para los controles de Figma `78:989` sin backend: toggle "Looking to Play", "Modalidad preferida", "Cambiar contraseña" y "Eliminar cuenta". Requiere endpoint, validación y pruebas.
- Ticket aparte para las notificaciones de mensajes: añadir la tarjeta al prototipo de Figma `78:989` y el RF de preferencias de notificación en `docs/`.
- Auditoría `figma-parity` de la vista de configuración con la app en ejecución (pendiente).
- Terminar CU-29 (bloquear usuario) y CU-30 (desbloquear usuario): revisar flujos end-to-end y paridad visual de los controles de bloqueo en el perfil.
- Fase 2 (2026-11-28, sin commit): autenticación con sesiones en `ActiveSessions`, preferencias por cuenta y edición desde perfil. Pendiente: `.env` local debe usar `PGUSER=letsplay_admin`; decidir el contraste de `#bb8484` (no cumple AA); alinear etiquetas de horario con LFG; `POST /api/reports` debe usar la sesión.
- Recuperación de contraseña restaurada en rama `feat/password-recovery`: UI con RecoveryForm, enlace en login, claves i18n, servicio y endpoint en backend con pruebas. El permiso de moderación ya está definido con `MODERATOR_USERNAMES` (ver `apps/backend/MEMORY.md`).
- Cerrar la pregunta `src-client`/`src-server` y registrar la decisión.
- Completar `1.5.1`, crear `1.5.2` y ampliar `1.5.3`.
