#!/usr/bin/env bash
set -euo pipefail

CONTAINER_NAME="letsplay"
DATABASE_NAME="letsplay"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
BACKUP_DIR="${BACKUP_DIR:-${SCRIPT_DIR}/backups}"
RETENTION_COUNT="${BACKUP_RETENTION_COUNT:-10}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
DB_BACKUP_FILE="${BACKUP_DIR}/${DATABASE_NAME}-${TIMESTAMP}.sql"
UPLOADS_DIR="${REPO_ROOT}/apps/backend/uploads"
UPLOADS_BACKUP_FILE="${BACKUP_DIR}/uploads-${TIMESTAMP}.tar.gz"

if ! docker ps --filter "name=${CONTAINER_NAME}" --filter "status=running" --format '{{.Names}}' | grep -qx "${CONTAINER_NAME}"; then
    echo "PostgreSQL container '${CONTAINER_NAME}' is not running. Start it with bash database/start-db.sh" >&2
    exit 1
fi

mkdir -p "${BACKUP_DIR}"

echo "Creating PostgreSQL backup: ${DB_BACKUP_FILE}"
docker exec "${CONTAINER_NAME}" pg_dump -U postgres -d "${DATABASE_NAME}" --clean --if-exists > "${DB_BACKUP_FILE}"

if [ -d "${UPLOADS_DIR}" ] && [ "$(ls -A "${UPLOADS_DIR}" 2>/dev/null)" ]; then
    if command -v tar >/dev/null 2>&1; then
        echo "Archiving uploads: ${UPLOADS_BACKUP_FILE}"
        tar -czf "${UPLOADS_BACKUP_FILE}" -C "${UPLOADS_DIR}" .
    fi
fi

# Keep only the most recent RETENTION_COUNT SQL backups to protect local disk space.
mapfile -t old_backups < <(ls -1t "${BACKUP_DIR}/${DATABASE_NAME}-"*.sql 2>/dev/null | tail -n +"$((RETENTION_COUNT + 1))" || true)
if [ "${#old_backups[@]}" -gt 0 ]; then
    rm -f "${old_backups[@]}"
fi

echo "Backup completed successfully: ${DB_BACKUP_FILE}"
