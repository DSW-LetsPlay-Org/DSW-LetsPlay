# MEMORY.md — apps/frontend

Memoria del cliente. Reglas en `AGENTS.md` de esta carpeta. Máximo ~50 líneas.

## Estado actual
- Configuración y preferencias (2026-12-08, sin commit): `pages/Settings.jsx` y `pages/Settings.css` (Figma `78:989`, dos columnas). `AccountPrivacySection` y `GamerPreferencesSection` ya no se montan en `ProfileForm`; se entra por el ítem `settings` de la barra lateral y por un botón junto a "Editar perfil" (`ConfirmedProfilePanel` → `onOpenSettings`). `VIEWS.SETTINGS` se persiste en `viewState` y está en `PROFILE_RETURN_VIEWS`. `AccountPrivacySection` perdió la prop `onRequestAccepted`. El título de preferencias va fuera de su tarjeta para que ambas columnas queden con encabezado + tarjeta a la misma altura. Claves `profile.gamerPreferences.*` movidas a `settings.gamerPreferences.*`; i18n: 745 claves por idioma.
- Follows públicos: commit `bcc8e43`. Privacidad y bloqueos (2026-11-27, sin commit): solicitudes entrantes, toggler privado/público y listas de bloqueados; `UserProfile` con bloquear/desbloquear junto a Follow. LFG, listas, perfil, posts y comentarios consultan estados remotos sin localStorage.
- Los autores de tarjetas de convocatoria LFG abren perfil con el mismo botón de accesibilidad que los compañeros compatibles.
- `npm run lint`, `npm run build` y paridad i18n limpios (518 claves por idioma).
- Auth (fase 2, 2026-11-28): `LoginForm`, `RegisterForm` y `AuthBrand` llaman a `/api/auth/*` con cookie de sesión. La sesión se consulta al arrancar (`fetchCurrentUser`). Recuperación de contraseña restaurada con `RecoveryForm`, enlace en `LoginForm`, i18n y soporte en `authService`.
- Preferencias por cuenta: `welcomeSurveyService` usa `/api/me/gamer-preferences`. `WelcomeSurvey` sirve para bienvenida (`mode="onboarding"`) y edición (`mode="edit"`), y `components/GamerPreferencesSection` la abre desde `ProfileForm`.
- Errores de la encuesta: `loadWelcomeSurvey` lanza error con `status`. 401 cierra sesión; otros fallos muestran reintento.
- `App.jsx` (merge resuelto 2026-11-27): sin sesión → auth. Con sesión sin encuesta → `WelcomeSurvey`. Con encuesta completa → shell con `ExploreGames` por defecto. `/admin` también exige sesión y encuesta. Logout en el header del shell y del admin.
- `useMessageSocket` reconecta cada 3 s tras un cierre inesperado. Si la sesión expiró, el intento se repite en bucle hasta que el usuario vuelva a entrar.
- Encuesta: formulario único según Figma `128-926`, con `AuthBrand`, tarjeta de 490px y botón "Aceptar". Archivos: `welcomeSurveyData.js`, `welcomeSurveyService.js`, `WelcomeSurvey.jsx`, `WelcomeSurveyPanels` (`SurveyOptionGroup`), `SurveyOptionChip`.
- Páginas: `ExploreGames`, `GameDetail` (drag & drop), `LfgSearch`, `ModerationPanel` (`/admin`).
- Componentes nuevos: `PostComments`, `ReportModal`, `ProfileFormPanels`, `SelectableChip`.
- `videogameService` (incluye uploads), `commentService`, `reportService` y `lfgService` consumen `/api/*` por el proxy de Vite a `:3001`. `authService`, `profileService` y `welcomeSurveyService` siguen en localStorage.
- Pendiente (2026-11-30): el dueño de la imagen se valida por el patrón de la URL, no consultando la sesión del upload. Los uploads que no se publican quedan huérfanos en `uploads/posts/`; falta limpieza.
- Crear publicación (2026-11-30, sin commit): `.app-create-post-button` abre `components/CreatePostModal` en cualquier vista. Hasta 3 imágenes, spoiler y borrador de texto en `letsPlay.postDraft` (`services/postDraftService.js`). Al publicar navega al perfil, que lista las publicaciones con `components/ProfilePosts`. Al publicar desde el perfil, `App` incrementa `postsReloadTick` y `ProfilePosts` recarga solo su lista, sin refrescar la página. i18n: 568 claves por idioma.
- Avatares de usuario (2026-12-06, sin commit): `components/UserAvatar` centraliza foto de perfil con iniciales de respaldo; se usa en header, perfil, follows, LFG, mensajes (bandeja y cabecera), posts, comentarios y compositores. Son decorativos (`aria-hidden`, `alt=""`). `getProfileInitials` vive en `UserAvatar.jsx`. i18n: 640 claves por idioma.
- Edición de publicaciones (2026-12-06, sin commit): `components/EditPostModal` reutiliza `CreatePostModal.css`; `ProfilePosts` muestra "Editar" solo en el perfil propio y dentro de 15 min, y el badge "Editado" cuando hay `updated_at`. `postService.updatePost` y `isPostEditable`. i18n: 660 claves por idioma.
- Persistencia de vista (2026-12-06, sin commit): al recargar (F5, Cmd+R) se mantienen `activeView` y sus ids en `sessionStorage` (`letsPlay.viewState`, `services/viewStateService.js`). No se persisten búsqueda, borradores ni modales. Logout, 401 y arranque sin sesión limpian la clave; el siguiente login empieza en `ExploreGames`. En Mensajes se restaura la bandeja salvo que se haya llegado con un peer (desde perfil o LFG), que reabre ese hilo.
- Inicio (2026-12-06, sin commit): `pages/Feed.jsx` es la vista por defecto y "Inicio" de la barra lateral. `hooks/useFeedPosts.js` pagina con cursor y `IntersectionObserver` (scroll infinito). Tarjeta en `components/FeedPostCard/`. `services/feedService.js` llama a `/api/feed`. `formatPostDate` ahora vive en `postService.js`. i18n: 668 claves por idioma.
- Búsqueda global (2026-12-07, sin commit): `components/Omnibox` con combobox y debounce de 250 ms; `pages/SearchResults` con pestañas y `hooks/useSearchResults`; `services/searchService` llama a `/api/search`. `SEARCH` no se restaura desde `viewState` y `ExploreGames` ya no depende del buscador del header. Filtros (2026-12-07): `components/SearchFilters` (combo box con pills), `data/searchFilters.js`, `hooks/useVideogameFilterOptions.js`; géneros/plataformas múltiples y visibilidad de perfiles/comunidades. Los filtros del omnibox se limpian al cerrarlo; los de `SearchResults` viven en `App`. i18n: 742 claves por idioma.
- Pendiente: el borrador se guarda al cerrar, no en cada tecla. Las imágenes del borrador no se conservan.
- Mensajería (2026-11-28, sin commit): vista `Messages` desde la barra lateral y desde "Enviar mensaje" del perfil y de LFG. Archivos: `pages/Messages.jsx`, `components/ConversationList`, `components/MessageThread`, `components/MessageComposer`, `hooks/useMessaging.js`, `hooks/useMessageSocket.js`, `services/messageService.js`, `data/messageRules.js`. `vite.config.js` añade el proxy `/ws`.
- Aviso de mensajes no leídos (2026-12-08, rama `feat/notifications`): `App` mantiene un `Set<peerId>` en memoria (`hooks/useUnreadMessages.js`). Fuera de Mensajes lo llena el socket global; dentro, `useMessaging` marca solo las conversaciones no abiertas con `onPeerUnread`. Punto rosa en la barra lateral y en `ConversationList`; abrir una conversación limpia solo ese peer. `useMessageSocket` acepta `{ enabled }` para no duplicar socket. Sin backend ni persistencia.
- Notificaciones de mensajes (2026-12-08, rama `feat/notification-management`, sin commit): tarjeta nueva en la columna derecha de `Settings` (`components/MessageNotificationsSection.jsx`) con `components/ToggleSwitch/`. Preferencia por cuenta en `localStorage` (`letsPlay.messageNotifications`, `services/messageNotificationsService.js`) cargada por `hooks/useMessageNotificationsPreference.js` en `App`. Solo oculta el punto de la barra lateral; la bandeja sigue marcando. i18n: 751 claves por idioma; `es.js` y `en.js` reindentados a 4 espacios.
- `npm run lint` y `npm run build` limpios; paridad i18n 540 claves por idioma.
- Mensajes (2026-11-28, sin commit, layout): `.messages-page` ocupa el ancho del workspace con tope de 1280px. Escritorio: `.messages-layout` mide `calc(100svh - 240px)` para que el bloque quepa sin scroll. Entre 720 y 960px la barra lateral se apila: alto `min(72vh, 680px)`. Móvil: alto auto.
- Scroll del hilo (2026-11-28, sin commit): abre en el último mensaje sin animación. Si llega un mensaje y estabas a menos de 80px del fondo, baja con animación. Si estabas arriba, muestra el botón "Nuevos mensajes". Tus propios mensajes siempre bajan. Cargar anteriores no mueve el scroll. Lógica en `MessageBubbleList.jsx`.
- Compositor: Enter envía y Shift+Enter salta línea. Táctil (`pointer: coarse`) no envía con Enter. Botón y Enter se bloquean con borrador vacío o con más de 300 palabras (`validateMessageDraft`). El contador se pone en `--over`.
- Cabecera del hilo con "Bloquear" (CU-29): confirmación en dos pasos y `blockUser` de `followService`. Tras bloquear, el hilo se cierra y la bandeja se recarga. `MessageThread` orquesta `MessageThreadHeader`, `MessageBubbleList` y `MessageComposer`.
- Pendiente: el color de error usa `--lp-primary-hover` porque no hay token de error. El usuario lo revisará.

## Decisiones (y por qué)
- 2026-12-08: `Settings` importa `ProfileForm.css` en lugar de duplicar las clases `profile-card` y `profile-button*` que usa la tarjeta de preferencias (decisión del usuario). No crear un CSS paralelo para `GamerPreferencesSection` mientras esas clases sirvan.
- 2026-11-26: la encuesta es obligatoria tras el primer registro o inicio de sesión. Géneros y plataformas: mínimo 1 y máximo 5. Disponibilidad: mínimo 1. Al guardar va directo al home, sin pantalla de confirmación. Motivo no registrado.
- i18n con mini-diccionario propio en `es.js` y `en.js`, sin librerías.
- 2026-11-27: tema claro. `--lp-*` es canónico y no habrá tema oscuro. Color primario de Figma `#bb8484` como `--lp-primary`.
- localStorage con async/await y try/catch. Ante fallo devuelve `null` o `false`.
- 2026-11-27: `/admin` exige sesión y encuesta completa. Motivo: el panel de moderación no debe ser público.
- 2026-11-27: tras autenticarse vista por defecto `ExploreGames`, no `ProfileForm`.
- 2026-11-28: la encuesta pasó a formulario único (sin pasos ni resumen) según Figma `128-926`. Tercera pregunta: "¿A qué hora sueles jugar?". "Siempre estoy disponible" es excluyente. Se conservan los IDs guardados y se añadieron `weekdayMornings` y `weekendAfternoons`. Sigue en localStorage hasta la fase de persistencia por cuenta.
- Pendiente de decisión: el blanco sobre `#bb8484` y el texto `#bb8484` sobre blanco tienen ~3.1:1 de contraste (no cumplen AA). Figma lo define así; hay que decidir si se ajusta. Las etiquetas de Figma "Indies", "Simulacion" y "XBOX" se escribieron como "Indie", "Simulación" y "Xbox".

- 2026-11-28: la sesión vive en el servidor (cookie `HttpOnly`), no en localStorage. Las respuestas de la encuesta son por cuenta. Ya no se importan respuestas locales antiguas.
- 2026-11-28: el registro envía los valores del enum de género (`MALE`, `FEMALE`, `NON_BINARY`, `OTHER`).
- 2026-11-28: en Mensajes el atajo Enter no se activa en pantallas táctiles, porque los teclados virtuales no tienen Shift. Ahí el envío queda en el botón.
- 2026-12-06: tras publicar se refresca solo la lista de posts con un contador (`postsReloadTick`), no con polling, WebSocket ni recarga completa. Es un `fetch` bajo demanda; el contador garantiza que el `useEffect` se ejecute en cada publicación.
- 2026-12-06: `sessionStorage` en vez de URL o `localStorage` para conservar la vista al recargar: no cambia URLs ni exige fallback SPA en el servidor, y no arrastra la vista a pestañas nuevas. Deep links quedan fuera por YAGNI.
- 2026-12-07: los filtros del omnibox viven en `Omnibox` y se limpian al cerrarlo; los de `SearchResults` viven en `App`. Ninguno se guarda en `viewState`. `SearchFilters` se reutiliza en ambos con variantes `panel` y `page`, y usa pills en un combo box expandible para reducir carga visual.
- 2026-12-08: el no leído de mensajes es solo del cliente y en memoria. La conversación abierta nunca se marca; el punto global existe mientras haya al menos un peer sin abrir. Si se necesita persistencia o conteo por conversación, requiere backend y migración.
- 2026-12-08: la preferencia de avisos de mensajes va en `localStorage` por cuenta y no en backend, por decisión del usuario (sin migración ni endpoint). Solo afecta al punto de la barra lateral; los puntos por conversación siguen siempre, porque desactivarla no debe ocultar mensajes. Al reactivar, el punto vuelve si había peers sin abrir (el `Set` no se limpia). La tarjeta no existe en Figma `78:989`; queda como extra.

## Bugs abiertos (verificados en código el 2026-11-27)
- Contraste: `ProfileForm.css` usa `--color-*` (tema oscuro de `index.css`), pero `App.css` fuerza fondo claro con `--lp-*`. Medido antes con DevTools: títulos 1.08 y chips 1.27. Lighthouse a11y 96. No re-medido.
- Indentación: varios JSX usan 2 espacios y el estándar exige 4. Se reformatearán más adelante, no antes. `i18n/es.js` y `i18n/en.js` ya quedaron a 4 espacios (2026-12-08); en esos dos archivos quedan 75 líneas de strings por encima de 100 caracteres.

## Errores a evitar
- No vuelvas a montar `AccountPrivacySection` ni `GamerPreferencesSection` en `ProfileForm`: ahora viven en `pages/Settings.jsx`. No reintroduzcas la prop `onRequestAccepted`.
- El usuario de sesión de `/api/auth/session` expone `id`, no `id_user`. Los componentes que reciben `currentUserId` desde `App` usan `currentUser.id`.
- `.app-body` se dimensiona por la barra lateral, no por la ventana. Con `flex: 1` el chat no llena la ventana; por eso Mensajes usa altura calculada. Si cambia el header, ajustar los 240px de `Messages.css`.
- En `MessageBubbleList` el efecto que hace scroll depende del id del último mensaje, no de la lista completa. Así cargar anteriores no mueve el scroll. No cambiarlo a "cualquier cambio de mensajes".
- La herramienta `fill` de DevTools corta textos de más de ~12 palabras. Para probar límites usar `type_text`.
- En merges de i18n, el auto-merge de git dejó `profile` anidado dentro de `survey.errors` y un `}}};` final. Tras resolver, comprobar que `en.js` y `es.js` tengan las mismas claves (script de paridad) y no solo que el archivo compile.
- No guardar en `letsPlay.viewState` el modal de publicar, la búsqueda ni el borrador. No sincronizar la conversación de Mensajes desde `App` mientras exista `key={messagePeerId}`, porque remonta la página.
- No dupliques la barra de filtros entre `Omnibox` y `SearchResults`: reutiliza `components/SearchFilters`. No persistas filtros en `viewState` ni en `sessionStorage`; el omnibox los limpia al cerrarse.
- No volver a conectar el input del header a `ExploreGames` ni persistir la consulta de búsqueda: `SEARCH` se normaliza a `FEED` al recargar y las sugerencias se cargan con `limit=3`.
- No limpies todos los no leídos al entrar a Mensajes: solo al abrir cada conversación. No marques el hilo activo como no leído ni abras un segundo socket en `App` mientras `Messages` ya tiene el suyo.
- No gates `ConversationList` ni `useMessaging` con la preferencia de avisos de mensajes: solo el punto de la barra lateral depende de ella. No leas ni escribas `letsPlay.messageNotifications` desde la tarjeta; el estado vive en `App`.

## Próximos pasos
- Feed (Figma `21-14`): faltan la pestaña "Para ti / Explorar", la columna derecha y las comunidades reales de la barra lateral (hoy placeholders). Auditoría `figma-parity` pendiente con la app en ejecución.
- CU-31/32 (mute) siguen fuera de alcance. Alinear perfil/settings con Figma en una auditoría visual ejecutada.
- Conectar `profileService` (perfil, foto y biblioteca) al backend.
- Revisar `ModerationPanel`: sus endpoints responden 401/403 hasta definir permisos.
- Documentar la encuesta en RF y ajustar `ProfileForm` según esa decisión.
