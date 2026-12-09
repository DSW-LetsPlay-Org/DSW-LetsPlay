#!/usr/bin/env bash
set -euo pipefail

CONTAINER_NAME="letsplay"
DATABASE_NAME="letsplay"

if [ $# -lt 1 ]; then
    echo "Usage: bash database/restore-db.sh <path-to-backup.sql>" >&2
    exit 1
fi

BACKUP_FILE="$1"
if [ ! -f "${BACKUP_FILE}" ]; then
    echo "Backup file not found: ${BACKUP_FILE}" >&2
    exit 1
fi

if ! docker ps --filter "name=${CONTAINER_NAME}" --filter "status=running" --format '{{.Names}}' | grep -qx "${CONTAINER_NAME}"; then
    echo "PostgreSQL container '${CONTAINER_NAME}' is not running." >&2
    exit 1
fi

echo "Restoring database '${DATABASE_NAME}' from ${BACKUP_FILE}..."
docker exec -i "${CONTAINER_NAME}" psql -v ON_ERROR_STOP=1 -U postgres -d "${DATABASE_NAME}" < "${BACKUP_FILE}"
echo "Database restored successfully."
