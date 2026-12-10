#!/usr/bin/env bash
set -euo pipefail
export MSYS_NO_PATHCONV=1

CONTAINER_NAME="letsplay"
DATABASE_NAME="letsplay"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
MIGRATIONS_DIR="${SCRIPT_DIR}/migrations"

"${SCRIPT_DIR}/start-db.sh"

run_sql() {
    docker exec -i "${CONTAINER_NAME}" psql -v ON_ERROR_STOP=1 -U postgres -d "${DATABASE_NAME}" "$@"
}

table_exists() {
    local table_name="$1"
    local result
    result="$(docker exec "${CONTAINER_NAME}" psql -tAc \
        "SELECT to_regclass('public.\"${table_name}\"') IS NOT NULL;" \
        -U postgres -d "${DATABASE_NAME}")"
    [ "${result}" = "t" ]
}

fk_is_cascade() {
    local constraint_name="$1"
    local result
    result="$(docker exec "${CONTAINER_NAME}" psql -tAc \
        "SELECT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = '${constraint_name}' AND confdeltype = 'c');" \
        -U postgres -d "${DATABASE_NAME}")"
    [ "${result}" = "t" ]
}

apply_if_missing_table() {
    local table_name="$1"
    local file_name="$2"
    if table_exists "${table_name}"; then
        echo "Skipping ${file_name} (table ${table_name} already exists)"
    else
        echo "Applying ${file_name}..."
        run_sql < "${MIGRATIONS_DIR}/${file_name}"
    fi
}

apply_if_missing_table "FollowRequests" "addPrivateAccountsAndFollowRequests.sql"
apply_if_missing_table "PostImages" "addPostImagesAndGeneralPosts.sql"

if fk_is_cascade "Post_id_user_fkey"; then
    echo "Skipping cascadePostDeletion.sql (cascade constraints already applied)"
else
    echo "Applying cascadePostDeletion.sql..."
    run_sql < "${MIGRATIONS_DIR}/cascadePostDeletion.sql"
fi

column_exists() {
    local table_name="$1"
    local column_name="$2"
    local result
    result="$(docker exec "${CONTAINER_NAME}" psql -tAc \
        "SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = '${table_name}' AND column_name = '${column_name}');" \
        -U postgres -d "${DATABASE_NAME}")"
    [ "${result}" = "t" ]
}

apply_if_missing_table "UserReview" "addUserReviews.sql"
apply_if_missing_table "ReportAppeals" "addReportAppealsAndNotifications.sql"
apply_if_missing_table "SocialNotifications" "addSocialNotifications.sql"

if column_exists "User" "role" && column_exists "User" "suspended_until"; then
    echo "Skipping addUserRoleAndTempSuspension.sql (columns already exist)"
else
    echo "Applying addUserRoleAndTempSuspension.sql..."
    run_sql < "${MIGRATIONS_DIR}/addUserRoleAndTempSuspension.sql"
fi

echo "Ensuring letsplay_admin privileges on all tables..."
run_sql -c 'GRANT SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON ALL TABLES IN SCHEMA public TO letsplay_admin;'

echo "Database ${DATABASE_NAME} is up to date."
echo "Next step: cd apps/backend && npx prisma generate"
