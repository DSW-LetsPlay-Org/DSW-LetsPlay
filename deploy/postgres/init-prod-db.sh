#!/usr/bin/env bash
set -euo pipefail

SQL_DIR="/opt/letsplay-sql"

if [ -z "${LETSPLAY_ADMIN_PASSWORD:-}" ]; then
    echo "LETSPLAY_ADMIN_PASSWORD must be set and non-empty" >&2
    exit 1
fi

psql -v ON_ERROR_STOP=1 --username "${POSTGRES_USER}" --dbname postgres \
    -f "${SQL_DIR}/roles.sql"

# Rotate the demo admin password and disable login on demo roles so no default credentials remain.
psql -v ON_ERROR_STOP=1 --username "${POSTGRES_USER}" --dbname postgres \
    -v admin_password="${LETSPLAY_ADMIN_PASSWORD}" <<'SQL'
SELECT format('ALTER ROLE letsplay_admin WITH LOGIN PASSWORD %L', :'admin_password') \gexec
ALTER ROLE letsplay_guest NOLOGIN PASSWORD NULL;
ALTER ROLE letsplay_user NOLOGIN PASSWORD NULL;
SQL

psql -v ON_ERROR_STOP=1 --username "${POSTGRES_USER}" --dbname "${POSTGRES_DB}" \
    -f "${SQL_DIR}/tables.sql"

psql -v ON_ERROR_STOP=1 --username "${POSTGRES_USER}" --dbname "${POSTGRES_DB}" \
    -f "${SQL_DIR}/permissions.sql"

if [ "${SEED_DEMO_DATA:-false}" = "true" ]; then
    psql -v ON_ERROR_STOP=1 --username "${POSTGRES_USER}" --dbname "${POSTGRES_DB}" \
        -f "${SQL_DIR}/seed.sql"
fi

echo "Production database ${POSTGRES_DB} initialized successfully."
