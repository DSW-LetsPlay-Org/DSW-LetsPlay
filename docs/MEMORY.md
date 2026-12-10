# MEMORY.md — docs

Memoria de la documentación. Reglas en `AGENTS.md` de esta carpeta. Máximo ~50 líneas.

## Estado actual
- Docs canónicos numerados: 1.1.1, 1.1.2, 1.2.1 a 1.2.5, 1.3.1, 1.3.2, 1.3.3, 1.5.1, 1.5.2 y 1.5.3.
- `1.3.1.Arquitectura.md` describe la arquitectura preparada para despliegue: SPA en Vercel y backend, Nginx y PostgreSQL en Docker; los diagramas BMP previos se conservan como referencia histórica porque muestran MongoDB y módulos obsoletos. También distingue roles de aplicación/DB, documenta suspensiones, limpieza periódica de uploads y la inicialización solo en volúmenes vacíos. La configuración no acredita que el sistema esté ya publicado.
- `1.3.4.IntegracionFrontendBackendBaseDatos.md` documenta la revisión estática del flujo frontend → backend → PostgreSQL, junto con los estados locales del cliente y las diferencias conocidas entre las vistas/permisos documentados y el acceso actual mediante Prisma.
- `1.6.2.ManualDeUsuarioYAdministracion.md` documenta el uso de usuario y moderación, límites conocidos y resultados de revisión manual con Chrome DevTools (2026-12-09). En esa sesión `/admin` respondió 403 para la cuenta existente, por lo que las acciones del panel se corroboraron en código, no se probaron en vivo.
- `1.5.1` es una plantilla. `1.5.3` cubre el manejo de secretos.
- Sueltos antiguos (`Requisitos funcionales.md`, `Casos de uso.md`, etc.) duplican el contenido de los numerados. No los edites.
- `EstandarDeCodigo.md` está en versión 1.1. El 2026-12-08 se actualizó para dejar la persistencia solo en PostgreSQL (líneas de stack, §4.4 y Anexo). La versión no se cambió. `1.2.4` y `1.5.2` (DEF-03) ya describen las imágenes en disco local (`apps/backend/uploads/`) con la ruta en PostgreSQL.
- Filtro de contenido sensible (2026-12-08, rama `feat/messages-content-scan`): `1.2.3` tiene el flujo alterno FA04 en CU-35 (contenido inapropiado) y `1.5.1` incluye los mensajes privados entre los endpoints filtrados, con los casos CP-MOD-07 y CP-MOD-08.
- Fase social (2026-11-27): privacidad, solicitudes y CU-29/30 implementados en código; CU-31/32 (mute), notificaciones y feed siguen fuera.
- Búsqueda global (2026-12-07): CU-36 actualizado con filtros contextuales por género/plataforma (solo videojuegos), visibilidad de perfiles y de comunidades, y búsqueda solo con filtros (FA04). RF-114 sin cambios.
- Bandeja prioritaria de reportes (2026-12-08, rama `feat/sus-cases-admin`): RF-96 ampliado en `1.2.1` y `1.2.2` con la consulta priorizada de cuentas y publicaciones, CU-18 con una extensión que describe el orden por usuarios distintos y la atribución de reportes indirectos, y `1.5.1` con la sección 1.3 y los casos CP-PRI-01 a CP-PRI-06. Sin IDs nuevos.
- `1.5.1` distingue las cinco cuentas de login (`jackie`, `tito`, `jermaine`, `marlon`, `michael`; contraseña `jackson`) de las 20 cuentas pobladas por `database/seed.sql`, cuyos hashes son placeholders. Incluye también el inventario de datos semilla.
- `1.5.1` incluye casos manuales CP-PER-01–05, CP-FOL-01–06 y CP-ACC-01–03; se mantienen pendientes hasta ejecución en la aplicación.
- `1.5.1` añade CP-CHAT-01–03, CP-MSG-01–04 y CP-NOT-01–05. Los no leídos y su aviso lateral son estado cliente; la preferencia solo oculta el indicador lateral.

## Decisiones (y por qué)
- IDs canónicos RF-01…RF-136, CU-01…CU-51, RN-01…RN-30. Actores: Visitante, Usuario, Moderador, Administrador.
- Links relativos al vault. No usar `file:///` porque rompen en otra máquina.
- `.obsidian/` no se commitea ni se edita.

## Errores a evitar
- No asumir IDs antiguos (RF ≤ 97, CU ≤ 19).
- No tratar `1.5.1` ni `1.5.3` como completados.

## Próximos pasos
- Corregir IDs de seguimiento: `1.2.3.CasosDeUso.md` asocia CU-26–28 con RF-104–106, pero `1.2.2.EspecificacionFuncional.md` asigna RF-98–100 al seguimiento y RF-104–106 a bloquear/silenciar. Revisar todas las referencias cruzadas antes de renumerar. Detectado el 2026-11-27 durante la fase pública de follows; no se corrigió en esa tarea.
- Todavía no se editaron CU/RF durante la fase de privacidad; auditar que los requisitos cubran aprobación/rechazo/cancelación, cuentas privadas, listas protegidas y la eliminación de follows/requests al bloquear.
- RF-127, RN-27 y CU-46 ya describen la persistencia por cuenta (2026-11-28). Falta reflejar sesiones y recuperación de contraseña en 1.2.* cuando se definan.
- Completar `1.5.1` y crear `1.5.2`.
- Ampliar `1.5.3`.
