# MEMORY.md — database

Memoria de PostgreSQL. Reglas en `AGENTS.md` de esta carpeta. Máximo ~50 líneas.

## Estado actual
- `database/migrations/addUserReviews.sql` (2026-12-09): aplicada a la DB de desarrollo; crea `UserReview` con validaciones, FK en cascada, índice por usuario reseñado/fecha y trigger `updated_at`. Confirmado con introspección Prisma.
- `database/migrations/addReportAppealsAndNotifications.sql` (2026-12-09): `Report.removal_scheduled_at`, enums `report_appeal_type`, `report_appeal_status` y `user_notification_type`, y tablas `ReportAppeals` (una apelación por reporte, `chk_report_appeal_review`) y `UserNotifications` (índice por usuario y fecha). Aplicada a la base de desarrollo; `tables.sql` y `LetsPlay.dbml` ya la reflejan.
- 27 tablas con `PostImages` (2026-12-06), `FollowRequests` (2026-11-27) y `ActiveSessions` (token_hash, id_user, created_at, expires_at), ambas con FK a `User`.
- Fase social (2026-11-27, schema/migración sin aplicar a DB compartida): `User.is_private DEFAULT false`, `FollowRequests` con PK dirigida y `idx_follow_requests_followed_requested_at`; `Follows` indexada por seguido.
- `database/migrations/addPostImagesAndGeneralPosts.sql` (2026-11-30): `Post.id_videogame` pasa a opcional y crea `PostImages` (hasta 3 por post, FK con borrado en cascada). Aplicada a la DB de desarrollo el 2026-12-06.
- `database/migrations/cascadePostDeletion.sql` (2026-12-06): borrar una cuenta elimina sus posts, y con ellos comentarios, reacciones, encuesta, opciones y votos. Aplicada a la DB de desarrollo.
- `database/migrations/addPrivateAccountsAndFollowRequests.sql` mantiene cuentas existentes públicas y elimina follows únicamente entre cuentas previamente bloqueadas. Validada en DB PostgreSQL temporal; temporal eliminada.
- `gender` admite `UNDEFINED`, `MALE`, `FEMALE`, `NON_BINARY` y `OTHER` (2026-11-28). `username` admite letras, números y guion bajo.
- Base recreada con `init-db.sh` el 2026-11-28 (se aceptó perder datos de prueba). Semilla: 20 usuarios.
- `seed.sql` carga el catálogo `Videogames` de forma idempotente.
- Las vistas `letsplay_guest` no incluyen `CommunityVideogames` ni `CommunityMembers`.

## Decisiones (y por qué)
- Modelo y SQL en inglés, con checks nombrados. `LetsPlay.dbml` es la referencia.
- `Follows` contiene solo accepted; solicitudes pendientes viven en `FollowRequests`. Block elimina ambas direcciones en una transacción; unblock no las restaura.
- Fechas en `timestamptz`. `updated_at` se actualiza con trigger.
- Integridad: CHECKs y triggers deferrables (rating 1–5; FK `Post → CommunityVideogames`). Triggers para `Report`, `Conversation`, `Message` (CU-35).
- Tablas y campos para `is_spoiler`, `Poll*`, `GamerPreference` y `LfgPost`.
- Ocho vistas filtran por `app.current_user_id`, que el backend fija con `SET LOCAL`.
- 2026-11-28: la mensajería usa `Conversation` y `Message` sin cambios de esquema. El follow mutuo (cuentas privadas) se valida en el backend dentro de la transacción de envío, no en un trigger. El trigger `fn_validate_message` ya rechaza bloqueos y participantes ajenos.

## Errores a evitar
- Las contraseñas de la semilla son placeholders, no bcrypt válido. Crear cuentas nuevas por el registro para probar.
- `CREATE ROLE` no admite `IF NOT EXISTS`. Usa un bloque `DO`.
- `CREATE DATABASE` va fuera de transacción.
- `GRANT` y `REVOKE` solo afectan objetos existentes: `tables.sql` debe ir antes que `permissions.sql`.
- Con Docker usa `-e POSTGRES_DB=postgres` antes de la imagen y `-d`. No existe `database/init.sql`.
- No usar `init-db.sh` para las migraciones; respaldar y aplicar el archivo una vez con `psql`. El dueño de las tablas es `postgres`, no `letsplay_admin`: usar `docker exec -i letsplay psql -U postgres -d letsplay -f ...`.

## Próximos pasos
- Revisar índices de las FK.
- Revisar privilegios de escritura por tabla y columna.
- Exponer `CommunityVideogames` y `CommunityMembers` a `letsplay_guest`.
