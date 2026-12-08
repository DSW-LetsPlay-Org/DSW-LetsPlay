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
- La lista de publicaciones del perfil se recarga con `postsReloadTick` (`App` → `ProfileForm` → `ProfilePosts`) tras publicar. No recargues la ventana ni remontes `ProfileForm` para refrescar posts.
- `pages/`: pantallas completas.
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
- La vista activa se conserva al recargar con `sessionStorage` (`letsPlay.viewState`, `services/viewStateService.js`). Guarda solo la vista y los ids de navegación; nunca datos de sesión, formularios ni modales. Se borra al cerrar sesión. Sin estado guardado, la vista por defecto es `Feed` (Inicio, `pages/Feed.jsx`).
- El aviso de mensajes no leídos es estado en memoria de `App` (`hooks/useUnreadMessages.js`). Fuera de Mensajes, el socket global añade el peer remitente; dentro, `useMessaging` lo hace solo para conversaciones no abiertas. La barra lateral muestra un punto si hay cualquier peer no leído y `ConversationList` muestra un punto por conversación. Abrir una conversación limpia solo ese peer. No se persiste, no se guarda en `viewState` y el backend no tiene estado de leído.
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
