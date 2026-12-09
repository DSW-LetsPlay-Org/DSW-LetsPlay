# AGENTS.md — apps/frontend

Aplican también las reglas de `/AGENTS.md`. Este archivo añade las específicas del cliente.

## Stack
- React 19 con Vite 8 y ESLint (JSX).
- No añadas librerías de i18n, estado, UI, routing o animación sin aprobación. La i18n actual es un mini-diccionario propio.

## Estilo
- Indentación de 4 espacios también en JSX y CSS. Hay archivos con 2 espacios; no los reformatees de paso.
- Comillas dobles en JS y en atributos JSX. Punto y coma al final de cada sentencia.

## Estructura
- `components/`: componentes reutilizables. Cada componente con su CSS junto a él.
- `components/EditPostModal/`: edición de publicaciones desde `ProfilePosts` (solo perfil propio). Reutiliza `CreatePostModal.css`, permite texto, spoiler e imágenes, y solo aparece dentro de la ventana de 15 minutos indicada por `updated_at`/`created_at`. El backend es la fuente de verdad.
- `components/SearchFilters/`: combo box "Filtros" reutilizado por `Omnibox` y `SearchResults`. Expande un menú de pills con géneros/plataformas (selección múltiple) y visibilidad de perfiles/comunidades (selección única). Usa tokens `--lp-*` y no `<select>`.
- `components/ToggleSwitch/`: switch accesible (`role="switch"` + `aria-checked`) con su etiqueta dentro del botón. Reutilizable; no hay otro switch en el cliente.
- `components/MessageNotificationsSection.jsx`: tarjeta de Configuración que activa o desactiva los avisos de mensajes. Recibe el valor y el callback desde `App`; no lee ni escribe almacenamiento por su cuenta.
- `components/ModerationPriority/`: ranking de cuentas y publicaciones más reportadas de la pestaña "Prioridad" de `ModerationPanel`. Consume `GET /api/reports/priority` a través de `hooks/usePriorityReports.js` y solo muestra datos: las acciones sobre cada reporte siguen en `ModerationPanel`.
- `components/ReceivedReports/`: sección "Reportes recibidos" de `pages/Settings.jsx` (columna izquierda, debajo de privacidad). Lista los reportes de la cuenta con `hooks/useReceivedReports.js`; el detalle (`ReceivedReportDetail.jsx`) muestra el comentario del moderador y la eliminación programada, y `AppealReportModal.jsx` envía la apelación. Solo muestra datos del backend y no expone al reportero.
- `components/ModerationAppeals/`: pestaña "Apelaciones" de `ModerationPanel`. Consume `hooks/useModerationAppeals.js` (solo `PENDING`). Al elegirla, el panel reemplaza su vista de bandeja y detalle por este componente.
- `components/ProfilePosts/`: lista las publicaciones de una cuenta. Se monta en `ProfileForm` (perfil propio, con `canEdit` y `postsReloadTick`) y en la pestaña "Publicaciones" de `pages/UserProfile.jsx` (otra cuenta, sin `canEdit` ni `postsReloadTick`). Esa pestaña es la activa por defecto; si la cuenta es privada y el espectador no la sigue, muestra `privacy.privateProfile` en lugar de la lista.
- La lista de publicaciones del perfil se recarga con `postsReloadTick` (`App` → `ProfileForm` → `ProfilePosts`) tras publicar. No recargues la ventana ni remontes `ProfileForm` para refrescar posts.
- `pages/`: pantallas completas.
- `pages/Settings.jsx`: vista "Configuración de perfil y preferencias" (Figma `78:989`). Renderiza `components/AccountPrivacySection` (columna izquierda) y, en la columna derecha, `components/GamerPreferencesSection` y `components/MessageNotificationsSection`; ninguna se monta en `ProfileForm`. Importa `ProfileForm.css` porque la tarjeta de preferencias reutiliza las clases `profile-card` y `profile-button*`.
- `services/`: acceso a datos, API y localStorage.
- `hooks/`: hooks personalizados (`useNombre.js`).
- `data/`: constantes de dominio.
- `i18n/`: `es.js`, `en.js` e `i18n.js`.

## Textos e i18n
- Todo texto visible va en `src/i18n/es.js` y `src/i18n/en.js`, con las mismas claves en ambos archivos.
- Usa el hook `useTranslation`. No escribas texto fijo en JSX.
- Antes de dar por cerrado un cambio de i18n, verifica que ambos idiomas tengan la misma estructura de claves.

## Estado y almacenamiento
- Para localStorage usa async/await con try/catch. Si falla, devuelve `null` o `false`.
- La vista activa se conserva al recargar con `sessionStorage` (`letsPlay.viewState`, `services/viewStateService.js`). Guarda solo la vista y los ids de navegación; nunca datos de sesión, formularios ni modales. Se borra al cerrar sesión. Sin estado guardado, la vista por defecto es `Feed` (Inicio, `pages/Feed.jsx`). `settings` también se persiste, y está en `PROFILE_RETURN_VIEWS` para que "Volver" desde un perfil abierto desde las solicitudes de seguimiento regrese a Configuración.
- El aviso de mensajes no leídos es estado en memoria de `App` (`hooks/useUnreadMessages.js`). Fuera de Mensajes, el socket global añade el peer remitente; dentro, `useMessaging` lo hace solo para conversaciones no abiertas. La barra lateral muestra un punto si hay cualquier peer no leído y `ConversationList` muestra un punto por conversación. Abrir una conversación limpia solo ese peer. No se persiste, no se guarda en `viewState` y el backend no tiene estado de leído.
- La preferencia de avisos de mensajes vive en `localStorage` (`letsPlay.messageNotifications`, mapa `{ [userId]: boolean }`, `services/messageNotificationsService.js`) y la carga `hooks/useMessageNotificationsPreference.js` en `App`. Solo condiciona el punto de la barra lateral: los puntos por conversación de la bandeja no dependen de ella. Valor ausente o inválido significa activado; no se borra al cerrar sesión.
- `useMessaging` recibe `currentUserId`, `onPeerUnread` y `onPeerRead`. No abras un segundo socket en `App` cuando `Messages` ya tiene el suyo; `useMessageSocket` acepta `{ enabled }`.
- El buscador del header es un omnibox global (`components/Omnibox` + `GET /api/search`); no filtra directamente `ExploreGames`. La búsqueda no se persiste en `sessionStorage`; al recargar, la vista vuelve a `Feed`. Los filtros del omnibox viven en memoria y se limpian cada vez que se cierra el omnibox. Los filtros de `SearchResults` viven en `App`, no se persisten y se limpian al cerrar sesión. El cliente envía el conjunto completo de filtros para que los conteos no cambien al cambiar de pestaña.

## Estilos y diseño
- El tema es claro. Las variables `--lp-*` (`App.css`) son las canónicas. No habrá tema oscuro.
- Usa solo `--lp-*` en componentes nuevos. Las variables `--color-*` (`index.css`) pertenecen al tema oscuro que no se usará.
- Los diseños deben coincidir con el prototipo de Figma `Let-s-Play`. Usa la skill `figma-parity` antes de cerrar un ticket de UI.

## Componentes y JSDoc
- Componentes en PascalCase con el mismo nombre que su archivo.
- Documenta con JSDoc los hooks y servicios públicos.

## Verificación
- `npm run lint` y `npm run build` en `apps/frontend/`, sin errores.
